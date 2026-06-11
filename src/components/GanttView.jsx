import React, { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { BUCKETS } from '../constants'
import AppHeader from './AppHeader'
import DetailPanel from './DetailPanel'
import styles from './GanttView.module.css'

const BAR_BG = {
  now:   'var(--color-lime-squeeze)',
  next:  'var(--color-amethyst-glow)',
  later: 'rgba(253,249,240,0.18)',
}
const BAR_COLOR = {
  now:   'var(--color-midnight-abyss)',
  next:  'var(--color-midnight-abyss)',
  later: 'var(--color-ghost-white)',
}

const BUCKET_LABELS = { now: 'Now', next: 'Next', later: 'Later' }

const LABEL_W = 200          // sticky row-label column width
const DRAG_THRESHOLD = 5     // px of movement before a press becomes a drag
const SCROLL_EDGE = 60       // px zone near container edges that triggers auto-scroll
const SCROLL_MAX = 14        // max px scrolled per frame

function toDateStr(date) {
  return date.toISOString().slice(0, 10)
}

function formatDate(isoStr) {
  return new Date(isoStr).toLocaleDateString('en', { day: 'numeric', month: 'short' })
}

function buildWeeks(tStart, tEnd) {
  const start = new Date(tStart)
  const dow = start.getDay()
  start.setDate(start.getDate() - (dow === 0 ? 6 : dow - 1))
  const extended = new Date(tEnd)
  extended.setDate(extended.getDate() + 6)
  const weeks = []
  const cursor = new Date(start)
  while (cursor <= extended) {
    weeks.push(new Date(cursor))
    cursor.setDate(cursor.getDate() + 7)
  }
  return weeks
}

function buildMonthSpans(weeks, tStart, tEnd) {
  const spans = []
  const cursor = new Date(tStart.getFullYear(), tStart.getMonth(), 1)
  const endBound = new Date(tEnd.getFullYear(), tEnd.getMonth() + 1, 0)
  while (cursor <= endBound) {
    const yr = cursor.getFullYear()
    const mo = cursor.getMonth()
    const mStart = new Date(yr, mo, 1)
    const mEnd   = new Date(yr, mo + 1, 0)
    const indices = weeks
      .map((w, i) => ({ w, i }))
      .filter(({ w }) => w >= mStart && w <= mEnd)
      .map(({ i }) => i)
    if (indices.length > 0) {
      spans.push({
        key: `${yr}-${mo}`,
        label: cursor.toLocaleDateString('en', { month: 'short', year: '2-digit' }),
        minIdx: indices[0],
        maxIdx: indices[indices.length - 1],
      })
    }
    cursor.setMonth(cursor.getMonth() + 1)
  }
  return spans
}

function weekLabel(monday, prevMonday) {
  const mo    = monday.getMonth()
  const prevMo = prevMonday ? prevMonday.getMonth() : -1
  if (prevMo === mo) return String(monday.getDate())
  return monday.toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

function barCols(item, weeks) {
  const iStart = new Date(item.start_date)
  const iEnd   = new Date(item.end_date)
  let s = -1, e = -1
  weeks.forEach((monday, i) => {
    const sunday = new Date(monday)
    sunday.setDate(monday.getDate() + 6)
    if (iStart <= sunday && iEnd >= monday) {
      if (s === -1) s = i
      e = i
    }
  })
  if (s === -1) return null
  return { col: `${s + 2} / ${e + 3}`, startIdx: s, endIdx: e }
}

function sundayOf(monday) {
  const d = new Date(monday)
  d.setDate(d.getDate() + 6)
  return d
}

function InlineCreateBar({ onSubmit, onCancel, onResizeDown }) {
  const [title, setTitle] = useState('')
  const submittingRef = useRef(false)

  function submit() {
    if (submittingRef.current) return
    const t = title.trim()
    if (!t) { onCancel(); return }
    submittingRef.current = true
    onSubmit(t)
  }

  return (
    <div className={`${styles.barGhost} ${styles.barGhostPending}`}>
      <div
        className={styles.resizeHandle}
        onPointerDown={e => onResizeDown(e, 'inline-resize-start')}
      />
      <input
        className={styles.inlineCreateInput}
        autoFocus
        placeholder="Title…"
        value={title}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') submit()
          else if (e.key === 'Escape') onCancel()
        }}
        onBlur={() => setTimeout(() => { if (!submittingRef.current) onCancel() }, 0)}
        onPointerDown={e => e.stopPropagation()}
      />
      <div
        className={`${styles.resizeHandle} ${styles.resizeHandleRight}`}
        onPointerDown={e => onResizeDown(e, 'inline-resize-end')}
      />
    </div>
  )
}

export default function GanttView({ items, updateItem, createItem, deleteItem, logEvent, realtimeIgnoreRef, view, setView, session, ownerMap }) {
  const [selectedItem, setSelectedItem]     = useState(null)
  const [inlineCreate, setInlineCreate]     = useState(null)   // { s, e } week indices
  const [activeDrag, setActiveDrag]         = useState(null)   // { mode, item } — render-safe mirror of the drag ref
  const [highlightRange, setHighlightRange] = useState(null)
  const [chipPos, setChipPos]               = useState(null)   // cursor-following chip for 'schedule' drags
  const [hoveredWeek, setHoveredWeek]       = useState(null)   // week index under the cursor (idle hover)
  const [activeFilters, setActiveFilters]   = useState(new Set(BUCKETS))

  const gridRef      = useRef(null)
  const containerRef = useRef(null)

  const drag = useRef({
    active: false,
    mode: null,      // 'schedule' | 'move' | 'resize-start' | 'resize-end' | 'inline-resize-start' | 'inline-resize-end'
    item: null,
    startIdx: null,
    grabOffset: 0,
    duration: 0,
    fixedIdx: null,  // for resize: the edge that doesn't move
  })
  const pendingDrag    = useRef(null)   // press waiting to cross DRAG_THRESHOLD
  const didDragRef     = useRef(false)  // swallows the click that follows a real drag
  const lastPointerRef = useRef({ x: 0, y: 0 })

  const scheduled   = useMemo(() => items.filter(i => i.start_date && i.end_date), [items])
  const unscheduled = useMemo(() => items.filter(i => !i.start_date || !i.end_date), [items])

  useEffect(() => {
    if (!selectedItem) return
    const updated = items.find(i => i.id === selectedItem.id)
    if (updated) setSelectedItem(updated)
    else setSelectedItem(null)
  }, [items, selectedItem?.id])

  useEffect(() => {
    realtimeIgnoreRef.current = selectedItem?.id ?? null
  }, [selectedItem?.id, realtimeIgnoreRef])

  useEffect(() => {
    document.body.style.userSelect = activeDrag ? 'none' : ''
    return () => { document.body.style.userSelect = '' }
  }, [activeDrag])

  const { weeks, monthSpans, gridTemplateColumns, gridTemplateRows } = useMemo(() => {
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    const dow = now.getDay()
    const currentMonday = new Date(now)
    currentMonday.setDate(now.getDate() - (dow === 0 ? 6 : dow - 1))

    let tStart = new Date(currentMonday)
    let tEnd   = new Date(now.getFullYear(), now.getMonth() + 4, 0)

    if (scheduled.length > 0) {
      const futureEnds = scheduled
        .filter(i => new Date(i.end_date) >= currentMonday)
        .map(i => new Date(i.end_date).getTime())
      if (futureEnds.length > 0) {
        const latest = new Date(Math.max(...futureEnds))
        if (latest > tEnd) tEnd = new Date(latest.getFullYear(), latest.getMonth() + 2, 0)
      }
    }

    const ws = buildWeeks(tStart, tEnd)
    const visible = scheduled.filter(item => new Date(item.end_date) >= ws[0])

    return {
      weeks: ws,
      monthSpans: buildMonthSpans(ws, tStart, tEnd),
      gridTemplateColumns: `${LABEL_W}px repeat(${ws.length}, minmax(64px, 1fr))`,
      gridTemplateRows: `40px 40px${visible.map(() => ' 48px').join('')}`,
    }
  }, [scheduled])

  const visibleScheduled = useMemo(() => {
    if (weeks.length === 0) return []
    return scheduled
      .filter(item =>
        new Date(item.end_date) >= weeks[0] && activeFilters.has(item.bucket)
      )
      .sort((a, b) =>
        (new Date(a.start_date) - new Date(b.start_date)) ||
        (new Date(a.end_date)   - new Date(b.end_date))   ||
        (a.sort_order - b.sort_order)
      )
  }, [scheduled, weeks, activeFilters])

  const filteredUnscheduled = useMemo(() =>
    unscheduled.filter(i => activeFilters.has(i.bucket))
  , [unscheduled, activeFilters])

  const todayWeekIdx = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return weeks.findIndex(monday => {
      const sunday = sundayOf(monday)
      return today >= monday && today <= sunday
    })
  }, [weeks])

  // ── Geometry hit-testing: never returns null, clamps to grid bounds ──
  function weekIdxFromX(clientX) {
    const grid = gridRef.current
    if (!grid || weeks.length === 0) return 0
    const rect = grid.getBoundingClientRect()
    const colWidth = (rect.width - LABEL_W) / weeks.length
    if (colWidth <= 0) return 0
    return Math.max(0, Math.min(weeks.length - 1, Math.floor((clientX - rect.left - LABEL_W) / colWidth)))
  }

  function isInGrid(clientX, clientY) {
    const grid = gridRef.current
    if (!grid) return false
    const rect = grid.getBoundingClientRect()
    return clientY >= rect.top && clientY <= rect.bottom &&
           clientX >= rect.left + LABEL_W && clientX <= rect.right
  }

  function updateDragAt(clientX, clientY) {
    const d = drag.current
    if (!d.active) return
    const i = weekIdxFromX(clientX)
    if (d.mode === 'inline-resize-start') {
      setInlineCreate({ s: Math.min(i, d.fixedIdx), e: d.fixedIdx })
    } else if (d.mode === 'inline-resize-end') {
      setInlineCreate({ s: d.fixedIdx, e: Math.max(i, d.fixedIdx) })
    } else if (d.mode === 'schedule') {
      setChipPos({ x: clientX, y: clientY })
      setHighlightRange(isInGrid(clientX, clientY) ? { s: i, e: i } : null)
    } else if (d.mode === 'move') {
      const newStart = Math.max(0, Math.min(weeks.length - d.duration, i - d.grabOffset))
      const newEnd   = Math.min(weeks.length - 1, newStart + d.duration - 1)
      setHighlightRange({ s: newStart, e: newEnd })
    } else if (d.mode === 'resize-start') {
      setHighlightRange({ s: Math.min(i, d.fixedIdx), e: d.fixedIdx })
    } else if (d.mode === 'resize-end') {
      setHighlightRange({ s: d.fixedIdx, e: Math.max(i, d.fixedIdx) })
    }
  }

  function resetDrag() {
    drag.current = { active: false, mode: null, item: null, startIdx: null, grabOffset: 0, duration: 0, fixedIdx: null }
    pendingDrag.current = null
    setActiveDrag(null)
    setHighlightRange(null)
    setChipPos(null)
  }

  // ── Document-level pointer handlers ──
  useEffect(() => {
    function onPointerMove(e) {
      lastPointerRef.current = { x: e.clientX, y: e.clientY }
      const pd = pendingDrag.current
      if (pd && !drag.current.active) {
        if (Math.hypot(e.clientX - pd.x, e.clientY - pd.y) <= DRAG_THRESHOLD) return
        // Promote the press to a real drag
        pendingDrag.current = null
        drag.current = { active: true, mode: pd.mode, item: pd.item, startIdx: pd.startIdx, grabOffset: pd.grabOffset, duration: pd.duration, fixedIdx: pd.fixedIdx }
        didDragRef.current = true
        setActiveDrag({ mode: pd.mode, item: pd.item })
        try { pd.target?.setPointerCapture?.(pd.pointerId) } catch { /* best-effort */ }
        if (pd.mode === 'move' || pd.mode === 'resize-start' || pd.mode === 'resize-end') {
          setHighlightRange({ s: pd.startIdx, e: pd.endIdx })
        } else if (pd.mode === 'schedule') {
          setChipPos({ x: e.clientX, y: e.clientY })
        }
      }
      if (!drag.current.active) return
      updateDragAt(e.clientX, e.clientY)
    }

    function onPointerUp(e) {
      pendingDrag.current = null
      if (!drag.current.active) return
      const d = drag.current
      resetDrag()
      // Swallow exactly one post-drag click, then re-enable clicks
      setTimeout(() => { didDragRef.current = false }, 0)

      const i = weekIdxFromX(e.clientX)

      if (d.mode === 'inline-resize-start' || d.mode === 'inline-resize-end') {
        // span already committed live to inlineCreate; nothing to persist until Enter
      } else if (d.mode === 'schedule') {
        if (!isInGrid(e.clientX, e.clientY)) return
        if (!weeks[i]) return
        updateItem(d.item.id, { start_date: toDateStr(weeks[i]), end_date: toDateStr(sundayOf(weeks[i])) })
      } else if (d.mode === 'move') {
        const newStart = Math.max(0, Math.min(weeks.length - d.duration, i - d.grabOffset))
        const newEnd   = Math.min(weeks.length - 1, newStart + d.duration - 1)
        if (!weeks[newStart] || !weeks[newEnd]) return
        updateItem(d.item.id, { start_date: toDateStr(weeks[newStart]), end_date: toDateStr(sundayOf(weeks[newEnd])) })
      } else if (d.mode === 'resize-start') {
        const newStart = Math.min(i, d.fixedIdx)
        updateItem(d.item.id, { start_date: toDateStr(weeks[newStart]), end_date: toDateStr(sundayOf(weeks[d.fixedIdx])) })
      } else if (d.mode === 'resize-end') {
        const newEnd = Math.max(i, d.fixedIdx)
        updateItem(d.item.id, { start_date: toDateStr(weeks[d.fixedIdx]), end_date: toDateStr(sundayOf(weeks[newEnd])) })
      }
    }

    function onPointerCancel() {
      if (!drag.current.active && !pendingDrag.current) return
      resetDrag()
      setTimeout(() => { didDragRef.current = false }, 0)
    }

    document.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('pointercancel', onPointerCancel)
    return () => {
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [weeks, updateItem])

  // ── Auto-scroll the container when dragging near its edges ──
  useEffect(() => {
    if (!activeDrag) return
    let raf
    function tick() {
      const c = containerRef.current
      if (c) {
        const { x, y } = lastPointerRef.current
        const r = c.getBoundingClientRect()
        const leftBound = r.left + LABEL_W
        let scrolled = false
        if (x < leftBound + SCROLL_EDGE && c.scrollLeft > 0) {
          c.scrollLeft -= Math.ceil(SCROLL_MAX * (1 - Math.max(0, x - leftBound) / SCROLL_EDGE))
          scrolled = true
        } else if (x > r.right - SCROLL_EDGE) {
          c.scrollLeft += Math.ceil(SCROLL_MAX * (1 - Math.max(0, r.right - x) / SCROLL_EDGE))
          scrolled = true
        }
        if (scrolled) updateDragAt(x, y)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [activeDrag])

  // ── Idle hover: subtly highlight the week column under the cursor ──
  function handleHoverMove(e) {
    if (drag.current.active || pendingDrag.current || inlineCreate) {
      if (hoveredWeek !== null) setHoveredWeek(null)
      return
    }
    const i = isInGrid(e.clientX, e.clientY) ? weekIdxFromX(e.clientX) : null
    setHoveredWeek(prev => (prev === i ? prev : i))
  }

  // ── Press handlers ──
  // Click a week to start a new 1-week item, then resize via the inline handles
  function handleCreateClick(idx) {
    if (didDragRef.current) return       // swallow the click that follows a bar drag
    setSelectedItem(null)
    setHoveredWeek(null)
    setInlineCreate({ s: idx, e: idx })
  }

  // Click the trailing "+ Add item" row → start a new item at the hovered week
  function handleAddRowClick(e) {
    handleCreateClick(weekIdxFromX(e.clientX))
  }

  // Drag the inline new-item bar's edges to grow/shrink its week span (no DB write until Enter)
  function handleInlineResizeDown(e, mode) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.preventDefault()   // keep the title input focused so onBlur doesn't cancel the row
    e.stopPropagation()
    if (!inlineCreate) return
    const fixedIdx = mode === 'inline-resize-start' ? inlineCreate.e : inlineCreate.s
    drag.current = { active: true, mode, item: null, startIdx: null, grabOffset: 0, duration: 0, fixedIdx }
    didDragRef.current = true
    setActiveDrag({ mode, item: null })
    try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* best-effort */ }
  }

  function handleBarPointerDown(e, item, startIdx, endIdx) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()
    const rect = e.currentTarget.getBoundingClientRect()
    const duration = endIdx - startIdx + 1
    const grabOffset = Math.min(Math.floor(((e.clientX - rect.left) / rect.width) * duration), duration - 1)
    pendingDrag.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, target: e.currentTarget, mode: 'move', item, startIdx, endIdx, grabOffset, duration, fixedIdx: null }
  }

  function handleResizePointerDown(e, item, startIdx, endIdx, mode) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.stopPropagation()
    const fixedIdx = mode === 'resize-start' ? endIdx : startIdx
    pendingDrag.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, target: e.currentTarget, mode, item, startIdx, endIdx, grabOffset: 0, duration: 0, fixedIdx }
  }

  function handleUnscheduledPointerDown(e, item) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    pendingDrag.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, target: e.currentTarget, mode: 'schedule', item, startIdx: null, endIdx: null, grabOffset: 0, duration: 0, fixedIdx: null }
  }

  function toggleFilter(bucket) {
    setActiveFilters(prev => {
      const next = new Set(prev)
      if (next.has(bucket)) {
        if (next.size === 1) return prev // keep at least one active
        next.delete(bucket)
      } else {
        next.add(bucket)
      }
      return next
    })
  }

  async function handleInlineCreate(title) {
    const range = inlineCreate
    if (!range || !weeks[range.s] || !weeks[range.e]) { setInlineCreate(null); return }
    const fields = {
      title,
      why: '',
      start_date: toDateStr(weeks[range.s]),
      end_date: toDateStr(sundayOf(weeks[range.e])),
    }
    const { data, error } = await createItem(fields, session.user.id)
    if (!error && data) await logEvent(data.id, 'created', null, 'later')
    setInlineCreate(null)
  }

  const isHighlighted = (i) => highlightRange && i >= highlightRange.s && i <= highlightRange.e
  const totalRows = visibleScheduled.length + 2
  const inlineRow = totalRows + 1
  const showAddRow = visibleScheduled.length > 0
  const contentEnd = totalRows + (inlineCreate ? 2 : 1)   // grid line after items (+ inline row)
  const addRow     = contentEnd                            // the trailing "+ Add item" row
  const gridEndRow = showAddRow ? contentEnd + 1 : contentEnd

  return (
    <div className={styles.page}>
      <AppHeader view={view} setView={setView}>
        {/* Bucket filter chips */}
        <div className={styles.filterChips}>
          {BUCKETS.map(b => (
            <button
              key={b}
              className={`${styles.filterChip} ${styles[`filterChip_${b}`]} ${activeFilters.has(b) ? styles.filterChipActive : ''}`}
              onClick={() => toggleFilter(b)}
            >
              {BUCKET_LABELS[b]}
            </button>
          ))}
        </div>
        <button className={styles.signOutBtn} onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </AppHeader>

      <div ref={containerRef} className={styles.ganttContainer}>
        <div
          ref={gridRef}
          className={styles.ganttGrid}
          style={{ gridTemplateColumns, gridTemplateRows: `${gridTemplateRows}${inlineCreate ? ' 48px' : ''}${showAddRow ? ' 44px' : ''}` }}
          onPointerMove={handleHoverMove}
          onPointerLeave={() => setHoveredWeek(null)}
        >

          {/* ── Hover highlight: subtle full-height column under the cursor ── */}
          {hoveredWeek != null && !activeDrag && (
            <div
              className={styles.weekHoverCol}
              style={{ gridColumn: hoveredWeek + 2, gridRow: `2 / ${gridEndRow}` }}
            />
          )}

          {/* ── Today vertical line ── */}
          {todayWeekIdx >= 0 && (
            <div
              className={styles.todayLine}
              style={{ gridColumn: todayWeekIdx + 2, gridRow: `1 / ${gridEndRow}` }}
            />
          )}

          {/* ── Row 1: Month labels ── */}
          <div className={styles.cornerCell} style={{ gridColumn: 1, gridRow: 1 }} />
          {monthSpans.map(m => (
            <div
              key={m.key}
              className={styles.monthCell}
              style={{ gridColumn: `${m.minIdx + 2} / ${m.maxIdx + 3}`, gridRow: 1 }}
            >
              {m.label}
            </div>
          ))}

          {/* ── Row 2: Week header cells ── */}
          <div className={`${styles.cornerCell} ${styles.cornerWeek}`} style={{ gridColumn: 1, gridRow: 2 }}>
            <span className={styles.createHint}>click a week to schedule</span>
          </div>
          {weeks.map((monday, i) => (
            <div
              key={i}
              className={`${styles.weekCell}${i === todayWeekIdx ? ` ${styles.weekToday}` : ''}${isHighlighted(i) ? ` ${styles.weekSelected}` : ''}`}
              style={{ gridColumn: i + 2, gridRow: 2 }}
              onClick={() => handleCreateClick(i)}
            >
              {weekLabel(monday, weeks[i - 1])}
            </div>
          ))}

          {/* ── Rows 3+: Item bars ── */}
          {visibleScheduled.map((item, idx) => {
            const bc = barCols(item, weeks)
            if (!bc) return null
            const dateLabel = `${formatDate(item.start_date)} → ${formatDate(item.end_date)}`
            return (
              <React.Fragment key={item.id}>
                <div
                  className={`${styles.rowBg}${idx % 2 !== 0 ? ` ${styles.rowBgAlt}` : ''}`}
                  style={{ gridColumn: `2 / ${weeks.length + 2}`, gridRow: idx + 3 }}
                />
                <div
                  className={styles.rowLabel}
                  style={{ gridColumn: 1, gridRow: idx + 3 }}
                  onClick={() => !didDragRef.current && setSelectedItem(item)}
                >
                  {item.title}
                </div>
                <div
                  className={styles.barCell}
                  style={{ gridColumn: bc.col, gridRow: idx + 3 }}
                >
                  <div
                    className={`${styles.bar}${activeDrag?.item?.id === item.id ? ` ${styles.barDragging}` : ''}`}
                    data-dates={dateLabel}
                    style={{
                      background: BAR_BG[item.bucket] ?? BAR_BG.later,
                      color: BAR_COLOR[item.bucket] ?? BAR_COLOR.later,
                    }}
                    onPointerDown={e => handleBarPointerDown(e, item, bc.startIdx, bc.endIdx)}
                    onClick={() => !didDragRef.current && setSelectedItem(item)}
                  >
                    <div
                      className={styles.resizeHandle}
                      onPointerDown={e => handleResizePointerDown(e, item, bc.startIdx, bc.endIdx, 'resize-start')}
                    />
                    <span className={styles.barLabel}>{item.title}</span>
                    <div
                      className={`${styles.resizeHandle} ${styles.resizeHandleRight}`}
                      onPointerDown={e => handleResizePointerDown(e, item, bc.startIdx, bc.endIdx, 'resize-end')}
                    />
                  </div>
                </div>
              </React.Fragment>
            )
          })}

          {/* ── Ghost bar: live preview while moving an existing bar ── */}
          {['move', 'resize-start', 'resize-end'].includes(activeDrag?.mode) && highlightRange && (() => {
            const draggedItem = activeDrag.item
            if (!draggedItem) return null
            const rowIdx = visibleScheduled.findIndex(i => i.id === draggedItem.id)
            if (rowIdx === -1) return null
            return (
              <div
                key="ghost"
                className={styles.barCell}
                style={{
                  gridColumn: `${highlightRange.s + 2} / ${highlightRange.e + 3}`,
                  gridRow: rowIdx + 3,
                  pointerEvents: 'none',
                  zIndex: 8,
                }}
              >
                <div
                  className={styles.barGhost}
                  style={{
                    background: BAR_BG[draggedItem.bucket] ?? BAR_BG.later,
                    color: BAR_COLOR[draggedItem.bucket] ?? BAR_COLOR.later,
                  }}
                >
                  <span className={styles.barLabel}>{draggedItem.title}</span>
                </div>
              </div>
            )
          })()}

          {/* ── Column zones: body click/drag-to-create ── */}
          {visibleScheduled.length > 0 && weeks.map((_, i) => (
            <div
              key={`zone-${i}`}
              className={styles.colZone}
              style={{ gridColumn: i + 2, gridRow: `3 / ${visibleScheduled.length + 3}` }}
              onClick={() => handleCreateClick(i)}
            />
          ))}

          {/* ── Inline create row ── */}
          {inlineCreate && (
            <>
              <div
                className={styles.rowBg}
                style={{ gridColumn: `2 / ${weeks.length + 2}`, gridRow: inlineRow }}
              />
              <div
                className={`${styles.rowLabel} ${styles.rowLabelNew}`}
                style={{ gridColumn: 1, gridRow: inlineRow }}
              >
                New item
              </div>
              <div
                className={styles.barCell}
                style={{ gridColumn: `${inlineCreate.s + 2} / ${inlineCreate.e + 3}`, gridRow: inlineRow, zIndex: 9 }}
              >
                <InlineCreateBar
                  onSubmit={handleInlineCreate}
                  onCancel={() => setInlineCreate(null)}
                  onResizeDown={handleInlineResizeDown}
                />
              </div>
            </>
          )}

          {/* ── Trailing "add" line: invites adding more below the last item ── */}
          {showAddRow && (
            <>
              <div
                className={`${styles.rowLabel} ${styles.addRowLabel}`}
                style={{ gridColumn: 1, gridRow: addRow }}
              >
                + Add item
              </div>
              <div
                className={styles.addRow}
                style={{ gridColumn: `2 / ${weeks.length + 2}`, gridRow: addRow }}
                onClick={handleAddRowClick}
              />
            </>
          )}
        </div>

        {visibleScheduled.length === 0 && !inlineCreate && (
          <p className={styles.emptyHint}>
            {scheduled.length > 0
              ? 'No items match the active filters.'
              : 'Click any week above, or drag an unscheduled item to the calendar to get started.'}
          </p>
        )}
      </div>

      {/* ── Floating chip following the cursor while scheduling ── */}
      {activeDrag?.mode === 'schedule' && chipPos && activeDrag.item && (
        <div className={styles.floatingChip} style={{ left: chipPos.x + 12, top: chipPos.y + 12 }}>
          {activeDrag.item.title}
        </div>
      )}

      {/* ── Unscheduled section ── */}
      {filteredUnscheduled.length > 0 && (
        <section className={styles.unscheduled}>
          <h3 className={styles.unscheduledHeading}>
            Unscheduled ({filteredUnscheduled.length}) — drag to calendar to schedule
          </h3>
          <div className={styles.unscheduledList}>
            {filteredUnscheduled.map(item => (
              <div
                key={item.id}
                className={`${styles.unscheduledItem}${activeDrag?.item?.id === item.id ? ` ${styles.unscheduledDragging}` : ''}`}
                onClick={() => !didDragRef.current && setSelectedItem(item)}
                onPointerDown={e => handleUnscheduledPointerDown(e, item)}
              >
                <span className={styles.dragHandle}>⠿</span>
                <span className={styles.unscheduledTitle}>{item.title}</span>
                <span className={`${styles.unscheduledBucket} ${styles[item.bucket]}`}>{item.bucket}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {selectedItem && (
        <DetailPanel
          item={selectedItem}
          ownerMap={ownerMap}
          onClose={() => setSelectedItem(null)}
          onUpdate={updateItem}
          onLogEvent={logEvent}
          onDelete={id => { deleteItem(id); setSelectedItem(null) }}
        />
      )}
    </div>
  )
}
