<script>
  import { onMount } from 'svelte';
  import TodoItemCard from './components/TodoItemCard.svelte';
  import {
    COLOR_PALETTE,
    DEFAULT_COLOR,
    MAX_ITEMS,
    MAX_TABS,
    buildFilename,
    buildJsonFilename,
    createId,
    createTab,
    fetchWorkspaceFromServer,
    getTabLabel,
    loadWorkspace,
    normalizeHexColor,
    normalizeLayout,
    parseWorkspaceJson,
    saveWorkspace,
    saveWorkspaceToServer,
    serializeWorkspace
  } from './lib/storage.js';
  import {
    CANVAS_HEIGHT,
    CANVAS_WIDTH,
    renderCalendar
  } from './lib/calendarCanvas.js';
  import { renderTodoList } from './lib/todoListCanvas.js';
  import { ensureHolidaysForYear } from './lib/koreanHolidays.js';
  import { canvasToA4LandscapePdfBlob } from './lib/pdfExport.js';

  const initialWorkspace = loadWorkspace();

  let tabs = $state(initialWorkspace.tabs);
  let activeTabId = $state(initialWorkspace.activeTabId);

  const activeIndex = $derived.by(() => {
    const idx = tabs.findIndex((t) => t.id === activeTabId);
    return idx >= 0 ? idx : 0;
  });
  const activeTab = $derived(tabs[activeIndex]);

  let editingTabId = $state(null);
  let editingTabTitle = $state('');
  let renameInputEl = $state(null);
  let colorInputText = $state(initialWorkspace.tabs[0]?.color || DEFAULT_COLOR);
  let isEditingColorText = false;

  function setTabColor(hex) {
    const normalized = normalizeHexColor(hex, DEFAULT_COLOR);
    if (tabs[activeIndex].color !== normalized) {
      tabs[activeIndex].color = normalized;
      markDirty();
    }
    colorInputText = normalized;
  }

  function handleNativeColorInput(e) {
    setTabColor(e.currentTarget.value);
  }

  function handleHexTextInput(e) {
    isEditingColorText = true;
    const raw = e.currentTarget.value;
    colorInputText = raw;
    const matched = raw.trim().match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (matched) {
      const normalized = normalizeHexColor(raw, DEFAULT_COLOR);
      if (tabs[activeIndex].color !== normalized) {
        tabs[activeIndex].color = normalized;
        markDirty();
      }
    }
  }

  function handleHexTextBlur() {
    isEditingColorText = false;
    const normalized = normalizeHexColor(colorInputText, tabs[activeIndex].color);
    if (tabs[activeIndex].color !== normalized) {
      tabs[activeIndex].color = normalized;
      markDirty();
    }
    colorInputText = normalized;
  }

  // Manual JSON persistence state (no auto-save on keystrokes)
  let storageMode = $state('loading'); // 'loading' | 'server' | 'local'
  let hasUnsavedChanges = $state(false);
  let saveStatus = $state('idle'); // 'idle' | 'saving' | 'saved' | 'error'
  let savedFeedbackTimer = null;

  let jsonFileInputEl = $state(null);
  let transferNotice = $state('');
  let transferNoticeType = $state('info'); // 'info' | 'error'
  let transferNoticeTimer = null;

  function showTransferNotice(message, type = 'info') {
    transferNotice = message;
    transferNoticeType = type;
    if (transferNoticeTimer) clearTimeout(transferNoticeTimer);
    transferNoticeTimer = setTimeout(() => {
      transferNotice = '';
    }, type === 'error' ? 5000 : 3500);
  }

  function handleExportJson() {
    if (editingTabId) commitRenameTab();
    const payload = serializeWorkspace(buildWorkspaceSnapshot());
    const json = `${JSON.stringify(payload, null, 2)}\n`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    triggerDownload(blob, buildJsonFilename());
    showTransferNotice(`전체 ${tabs.length}개 탭을 JSON 파일로 내보냈어요.`);
  }

  function handleImportClick() {
    jsonFileInputEl?.click();
  }

  async function handleImportJsonFile(e) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const workspace = parseWorkspaceJson(parsed);

      editingTabId = null;
      isEditingColorText = false;
      tabs = workspace.tabs;
      activeTabId = workspace.activeTabId;
      saveWorkspace(workspace);
      if (storageMode === 'server') {
        await saveWorkspaceToServer(workspace);
      }
      hasUnsavedChanges = false;
      saveStatus = 'saved';
      if (savedFeedbackTimer) clearTimeout(savedFeedbackTimer);
      savedFeedbackTimer = setTimeout(() => {
        if (saveStatus === 'saved') saveStatus = 'idle';
      }, 2500);
      showTransferNotice(`${workspace.tabs.length}개 탭 데이터를 가져왔어요.`);
    } catch (err) {
      const msg =
        err instanceof SyntaxError
          ? 'JSON 파일 형식이 올바르지 않아요.'
          : err?.message || 'JSON 파일을 가져오지 못했어요.';
      showTransferNotice(msg, 'error');
    }
  }

  function markDirty() {
    hasUnsavedChanges = true;
    if (saveStatus === 'saved' || saveStatus === 'error') {
      saveStatus = 'idle';
    }
  }

  function setTabLayout(nextLayout) {
    const normalized = normalizeLayout(nextLayout);
    if (tabs[activeIndex].layout !== normalized) {
      tabs[activeIndex].layout = normalized;
      markDirty();
      redrawNow();
    }
  }

  function buildWorkspaceSnapshot() {
    return {
      activeTabId,
      tabs: tabs.map((tab) => ({
        id: tab.id,
        title: tab.title,
        name: tab.name,
        color: normalizeHexColor(tab.color, DEFAULT_COLOR),
        layout: normalizeLayout(tab.layout),
        year: tab.year,
        month: tab.month,
        sticker: tab.sticker,
        praise: tab.praise,
        items: tab.items.map((item) => ({
          text: item.text,
          days: [...item.days]
        }))
      }))
    };
  }

  function selectTab(id) {
    if (editingTabId && editingTabId !== id) {
      commitRenameTab();
    }
    isEditingColorText = false;
    if (activeTabId !== id) {
      activeTabId = id;
    }
  }

  function addTab() {
    if (tabs.length >= MAX_TABS) return;
    if (editingTabId) commitRenameTab();
    isEditingColorText = false;
    const newTab = createTab({
      year: activeTab.year,
      month: activeTab.month
    });
    tabs.push(newTab);
    activeTabId = newTab.id;
    markDirty();
  }

  function removeTab(idx) {
    if (tabs.length <= 1) return;
    const target = tabs[idx];
    const label = getTabLabel(target, idx);
    if (!window.confirm(`'${label}' 탭을 삭제할까요?`)) return;
    if (editingTabId === target.id) {
      editingTabId = null;
    }
    const wasActive = target.id === activeTabId;
    tabs.splice(idx, 1);
    if (wasActive) {
      activeTabId = tabs[Math.max(0, idx - 1)].id;
    }
    markDirty();
  }

  function startRenameTab(tab) {
    editingTabId = tab.id;
    editingTabTitle = tab.title || tab.name || '';
  }

  function commitRenameTab() {
    if (!editingTabId) return;
    const target = tabs.find((t) => t.id === editingTabId);
    if (target) {
      const nextTitle = editingTabTitle.trim().slice(0, 16);
      if (target.title !== nextTitle) {
        target.title = nextTitle;
        markDirty();
      }
    }
    editingTabId = null;
  }

  function cancelRenameTab() {
    editingTabId = null;
  }

  function handleRenameKeydown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRenameTab();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRenameTab();
    }
  }

  async function handleSave() {
    if (saveStatus === 'saving') return;
    if (editingTabId) commitRenameTab();

    const snapshot = buildWorkspaceSnapshot();
    saveStatus = 'saving';
    if (savedFeedbackTimer) {
      clearTimeout(savedFeedbackTimer);
      savedFeedbackTimer = null;
    }

    saveWorkspace(snapshot);

    if (storageMode !== 'local') {
      const ok = await saveWorkspaceToServer(snapshot);
      if (ok) {
        storageMode = 'server';
        hasUnsavedChanges = false;
        saveStatus = 'saved';
      } else if (storageMode === 'server') {
        saveStatus = 'error';
        return;
      } else {
        storageMode = 'local';
        hasUnsavedChanges = false;
        saveStatus = 'saved';
      }
    } else {
      hasUnsavedChanges = false;
      saveStatus = 'saved';
    }

    savedFeedbackTimer = setTimeout(() => {
      if (saveStatus === 'saved') {
        saveStatus = 'idle';
      }
    }, 2500);
  }

  let canvasEl = $state(null);
  let zoomCanvasEl = $state(null);
  let lightboxBodyEl = $state(null);
  let printSrc = $state('');
  let isCrowded = $state(false);
  let hasActiveItems = $state(true);
  let fontsLoadedTick = $state(0);
  let holidaysTick = $state(0);
  let renderTick = $state(0);
  let isInAppBrowser = $state(false);
  let panelCollapsed = $state(false);
  let isZoomOpen = $state(false);
  let zoomLevel = $state(1);
  let isPanning = $state(false);

  const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5];
  let panStart = { x: 0, y: 0, scrollLeft: 0, scrollTop: 0, moved: false };

  const zoomLabel = $derived(zoomLevel === 1 ? '화면 맞춤' : `${Math.round(zoomLevel * 100)}%`);
  const canZoomOut = $derived(zoomLevel > ZOOM_STEPS[0]);
  const canZoomIn = $derived(zoomLevel < ZOOM_STEPS[ZOOM_STEPS.length - 1]);

  let redrawTimer = null;
  let hasDrawnOnce = false;

  function redrawNow() {
    if (redrawTimer) {
      clearTimeout(redrawTimer);
      redrawTimer = null;
    }
    if (!canvasEl) return;
    const tab = tabs[activeIndex];
    const renderState = {
      name: tab.name,
      color: tab.color,
      year: tab.year,
      month: tab.month,
      items: tab.items.map((item) => ({
        text: item.text,
        days: [...item.days]
      })),
      sticker: tab.sticker,
      praise: tab.praise
    };
    const result =
      tab.layout === 'todo'
        ? renderTodoList(canvasEl, renderState)
        : renderCalendar(canvasEl, renderState);
    isCrowded = result.isCrowded;
    hasActiveItems = result.hasActiveItems;
    hasDrawnOnce = true;
    renderTick += 1;
  }

  function openZoom() {
    redrawNow();
    zoomLevel = 1;
    isZoomOpen = true;
  }

  function closeZoom() {
    isZoomOpen = false;
    isPanning = false;
  }

  function zoomIn() {
    const next = ZOOM_STEPS.find((step) => step > zoomLevel);
    if (next) zoomLevel = next;
  }

  function zoomOut() {
    const prev = [...ZOOM_STEPS].reverse().find((step) => step < zoomLevel);
    if (prev) zoomLevel = prev;
  }

  function resetZoom() {
    zoomLevel = 1;
    if (lightboxBodyEl) {
      lightboxBodyEl.scrollTo({ top: 0, left: 0 });
    }
  }

  function handleWindowKeydown(e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      handleSave();
      return;
    }
    if (!isZoomOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeZoom();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      zoomIn();
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      zoomOut();
    } else if (e.key === '0') {
      e.preventDefault();
      resetZoom();
    }
  }

  function handleLightboxPointerDown(e) {
    if (zoomLevel <= 1 || !lightboxBodyEl || e.button !== 0 || e.pointerType !== 'mouse') return;
    isPanning = true;
    panStart = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: lightboxBodyEl.scrollLeft,
      scrollTop: lightboxBodyEl.scrollTop,
      moved: false
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handleLightboxPointerMove(e) {
    if (!isPanning || !lightboxBodyEl) return;
    const dx = e.clientX - panStart.x;
    const dy = e.clientY - panStart.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      panStart.moved = true;
    }
    lightboxBodyEl.scrollLeft = panStart.scrollLeft - dx;
    lightboxBodyEl.scrollTop = panStart.scrollTop - dy;
  }

  function handleLightboxPointerUp() {
    isPanning = false;
  }

  function handleLightboxBackdropClick(e) {
    if (panStart.moved) {
      panStart.moved = false;
      return;
    }
    if (e.target === e.currentTarget) {
      closeZoom();
    }
  }

  const warningMessage = $derived.by(() => {
    if (!hasActiveItems) {
      return '할 일을 한 가지 이상 적어 주세요.';
    }
    if (isCrowded) {
      return '하루에 할 일이 많아서 글씨가 작아졌어요. 인쇄 전에 미리보기를 확대해 확인해 주세요.';
    }
    return '';
  });

  function prevMonth() {
    const tab = tabs[activeIndex];
    if (tab.month === 1) {
      tab.year -= 1;
      tab.month = 12;
    } else {
      tab.month -= 1;
    }
    markDirty();
  }

  function nextMonth() {
    const tab = tabs[activeIndex];
    if (tab.month === 12) {
      tab.year += 1;
      tab.month = 1;
    } else {
      tab.month += 1;
    }
    markDirty();
  }

  function addItem() {
    const tab = tabs[activeIndex];
    if (tab.items.length >= MAX_ITEMS) return;
    tab.items.push({
      id: createId(),
      text: '',
      days: [true, true, true, true, true, true, true]
    });
    markDirty();
  }

  function removeItem(idx) {
    tabs[activeIndex].items.splice(idx, 1);
    markDirty();
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handlePrint() {
    if (!canvasEl) return;
    redrawNow();
    printSrc = canvasEl.toDataURL('image/png');
    requestAnimationFrame(() => {
      setTimeout(() => window.print(), 60);
    });
  }

  function handleSavePdf() {
    if (!canvasEl) return;
    redrawNow();
    const tab = tabs[activeIndex];
    const blob = canvasToA4LandscapePdfBlob(canvasEl);
    triggerDownload(
      blob,
      buildFilename(tab.name || tab.title, tab.year, tab.month, 'pdf', tab.layout)
    );
  }

  function handleSavePng() {
    if (!canvasEl) return;
    redrawNow();
    const tab = tabs[activeIndex];
    const filename = buildFilename(tab.name || tab.title, tab.year, tab.month, 'png', tab.layout);
    if (canvasEl.toBlob) {
      canvasEl.toBlob((blob) => {
        if (blob) triggerDownload(blob, filename);
      }, 'image/png');
    } else {
      const a = document.createElement('a');
      a.href = canvasEl.toDataURL('image/png');
      a.download = filename;
      a.click();
    }
  }

  // Fetch South Korean public holidays for the active year (skipped if already cached locally)
  $effect(() => {
    const targetYear = tabs[activeIndex].year;
    ensureHolidaysForYear(targetYear).then((updated) => {
      if (updated) {
        holidaysTick += 1;
      }
    });
  });

  // Keep hex text input synced when switching tabs or loading saved data
  $effect(() => {
    const currentColor = tabs[activeIndex].color;
    if (!isEditingColorText) {
      colorInputText = currentColor;
    }
  });

  // Debounced redraw of high-res 3508x2480 canvas so typing stays smooth
  $effect(() => {
    const _tick = fontsLoadedTick;
    const _holidays = holidaysTick;
    const tab = tabs[activeIndex];
    void _tick;
    void _holidays;
    void tab.name;
    void tab.color;
    void tab.layout;
    void tab.year;
    void tab.month;
    void tab.sticker;
    void tab.praise;
    for (const item of tab.items) {
      void item.text;
      for (const d of item.days) {
        void d;
      }
    }

    if (!canvasEl) return;

    if (!hasDrawnOnce) {
      redrawNow();
      return;
    }

    if (redrawTimer) clearTimeout(redrawTimer);
    redrawTimer = setTimeout(() => {
      redrawNow();
    }, 120);

    return () => {
      if (redrawTimer) {
        clearTimeout(redrawTimer);
        redrawTimer = null;
      }
    };
  });

  // Focus inline tab rename input when opened
  $effect(() => {
    if (editingTabId && renameInputEl) {
      renameInputEl.focus();
      renameInputEl.select();
    }
  });

  // Sync high-resolution calendar onto the fullscreen zoom canvas when open
  $effect(() => {
    const _rendered = renderTick;
    void _rendered;
    if (!isZoomOpen || !zoomCanvasEl || !canvasEl) return;
    const ctx = zoomCanvasEl.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.drawImage(canvasEl, 0, 0);
  });

  // Lock page scrolling while fullscreen preview modal is open
  $effect(() => {
    if (!isZoomOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  });

  onMount(() => {
    const ua = navigator.userAgent || '';
    isInAppBrowser = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(ua);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        fontsLoadedTick += 1;
      });
    }

    // Load saved JSON file on startup if it exists (never auto-writes)
    (async () => {
      const result = await fetchWorkspaceFromServer();
      if (result.available && result.exists && result.workspace) {
        tabs = result.workspace.tabs;
        activeTabId = result.workspace.activeTabId;
        saveWorkspace(result.workspace);
        storageMode = 'server';
        hasUnsavedChanges = false;
      } else if (result.available) {
        storageMode = 'server';
      } else {
        storageMode = 'local';
      }
    })();

    return () => {
      if (redrawTimer) {
        clearTimeout(redrawTimer);
        redrawTimer = null;
      }
      if (savedFeedbackTimer) {
        clearTimeout(savedFeedbackTimer);
        savedFeedbackTimer = null;
      }
      if (transferNoticeTimer) {
        clearTimeout(transferNoticeTimer);
        transferNoticeTimer = null;
      }
    };
  });
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="wrap">
  {#if isInAppBrowser}
    <div class="inapp" role="status">
      카카오톡·네이버 등 앱 안에서 열면 저장이나 인쇄가 막힐 수 있어요. 오른쪽 아래 점 세 개 메뉴에서 사파리나 크롬으로 열어 주세요.
    </div>
  {/if}

  <nav class="tab-bar" aria-label="달력 탭 목록">
    <div class="tab-list" role="tablist" aria-label="달력 탭">
      {#each tabs as tab, idx (tab.id)}
        <div class={['tab-item', tab.id === activeTab.id && 'active']} role="presentation">
          {#if editingTabId === tab.id}
            <input
              bind:this={renameInputEl}
              class="tab-rename-input"
              type="text"
              maxlength="16"
              bind:value={editingTabTitle}
              placeholder={tab.name || `달력 ${idx + 1}`}
              aria-label="탭 이름 입력"
              onblur={commitRenameTab}
              onkeydown={handleRenameKeydown}
            />
          {:else}
            <button
              type="button"
              class="tab-select"
              role="tab"
              aria-selected={tab.id === activeTab.id}
              onclick={() => selectTab(tab.id)}
              ondblclick={() => startRenameTab(tab)}
              title="더블클릭해서 탭 이름 바꾸기"
            >
              <span class="tab-color-dot" style={`background: ${tab.color}`} aria-hidden="true"></span>
              <span>{getTabLabel(tab, idx)}</span>
            </button>
            {#if tab.id === activeTab.id}
              <button
                type="button"
                class="tab-icon"
                aria-label={`${getTabLabel(tab, idx)} 탭 이름 바꾸기`}
                title="탭 이름 바꾸기"
                onclick={() => startRenameTab(tab)}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.8 12.4 2.5 13.5l1.1-3.3 7.7-7.5Z"
                    stroke="currentColor"
                    stroke-width="1.4"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
            {/if}
            {#if tabs.length > 1}
              <button
                type="button"
                class="tab-icon del"
                aria-label={`${getTabLabel(tab, idx)} 탭 삭제`}
                title="탭 삭제"
                onclick={() => removeTab(idx)}
              >
                ×
              </button>
            {/if}
          {/if}
        </div>
      {/each}

      <button
        type="button"
        class="tab-add"
        onclick={addTab}
        disabled={tabs.length >= MAX_TABS}
        title={tabs.length >= MAX_TABS ? `최대 ${MAX_TABS}개까지 만들 수 있어요` : '새 탭 추가'}
      >
        + 새 탭
      </button>
    </div>

    <div class="bar-right">
      <button
        type="button"
        class="io-btn"
        onclick={handleExportJson}
        title="모든 탭 데이터를 JSON 파일로 내보내기"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 2.5v7.5m0 0-2.8-2.8M8 10l2.8-2.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M2.5 11.5v1a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
        <span>JSON 내보내기</span>
      </button>

      <button
        type="button"
        class="io-btn"
        onclick={handleImportClick}
        title="저장해 둔 JSON 파일 가져오기"
      >
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M8 10V2.5m0 0L5.2 5.3M8 2.5l2.8 2.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M2.5 11.5v1a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5v-1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
        </svg>
        <span>JSON 가져오기</span>
      </button>

      <input
        bind:this={jsonFileInputEl}
        class="sr-only"
        type="file"
        accept="application/json,.json"
        onchange={handleImportJsonFile}
      />

      <button
        type="button"
        class={['save-btn', hasUnsavedChanges && 'dirty', saveStatus]}
        onclick={handleSave}
        disabled={saveStatus === 'saving'}
        title={storageMode === 'server' ? 'data/calendar-data.json 파일에 저장 (Ctrl/Cmd + S)' : '브라우저에 JSON으로 저장 (Ctrl/Cmd + S)'}
      >
        {#if saveStatus === 'saving'}
          <span>저장 중...</span>
        {:else if saveStatus === 'error'}
          <span>저장 실패 · 다시 저장</span>
        {:else if saveStatus === 'saved' && !hasUnsavedChanges}
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3.2 8.4 6.5 11.7 12.8 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span>저장됨</span>
        {:else}
          {#if hasUnsavedChanges}
            <span class="dirty-dot" aria-hidden="true"></span>
          {/if}
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 2.5h8.2L13.5 4.8V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
            <path d="M5 2.5v3.5h5.2V2.5M5 13.5V9h6v4.5" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
          </svg>
          <span>저장</span>
        {/if}
      </button>
    </div>
  </nav>

  {#if transferNotice}
    <div class={['transfer-notice', transferNoticeType === 'error' && 'error']} role="status" aria-live="polite">
      <span>{transferNotice}</span>
      <button
        type="button"
        class="notice-close"
        aria-label="알림 닫기"
        onclick={() => (transferNotice = '')}
      >
        ×
      </button>
    </div>
  {/if}

  <main class={['layout', panelCollapsed && 'panel-collapsed']}>
    <form id="form" class="panel" onsubmit={(e) => e.preventDefault()}>
      <div class="field">
        <label class="label" for="name">아이 이름</label>
        <input
          id="name"
          type="text"
          maxlength="8"
          bind:value={tabs[activeIndex].name}
          oninput={markDirty}
          placeholder="예) 줄리"
          autocomplete="off"
        />
      </div>

      <div class="field">
        <label class="label" for="colorHex">달력 색상</label>
        <div class="color-swatches" role="group" aria-label="추천 색상">
          {#each COLOR_PALETTE as preset}
            <button
              type="button"
              class={['swatch', activeTab.color.toLowerCase() === preset.hex && 'selected']}
              style={`--swatch: ${preset.hex}`}
              aria-label={preset.label}
              aria-pressed={activeTab.color.toLowerCase() === preset.hex}
              title={`${preset.label} (${preset.hex})`}
              onclick={() => setTabColor(preset.hex)}
            ></button>
          {/each}
        </div>
        <div class="color-input-row">
          <label class="color-picker-wrap" title="팔레트에서 색상 직접 선택">
            <input
              type="color"
              class="color-native"
              value={activeTab.color}
              oninput={handleNativeColorInput}
              aria-label="컬러 팔레트에서 선택"
            />
            <span class="color-preview" style={`background: ${activeTab.color}`}></span>
          </label>
          <input
            id="colorHex"
            type="text"
            maxlength="7"
            value={colorInputText}
            oninput={handleHexTextInput}
            onblur={handleHexTextBlur}
            placeholder="#1d5c58"
            spellcheck="false"
            autocomplete="off"
            aria-label="색상 코드 입력"
          />
        </div>
      </div>

      <div class="field">
        <span class="label">몇 월 달력인가요?</span>
        <div class="month">
          <button type="button" id="prev" aria-label="이전 달" onclick={prevMonth}>‹</button>
          <output id="monthLabel" aria-live="polite">{activeTab.year}년 {activeTab.month}월</output>
          <button type="button" id="next" aria-label="다음 달" onclick={nextMonth}>›</button>
        </div>
      </div>

      <div class="field items">
        <div class="items-head">
          <span class="label">할 일</span>
          <small id="count">{activeTab.items.length} / {MAX_ITEMS}개</small>
        </div>

        <div class="item-list">
          {#each activeTab.items as item, idx (item.id)}
            <TodoItemCard
              {item}
              index={idx}
              onRemove={removeItem}
              onChange={markDirty}
            />
          {/each}
        </div>

        <button
          type="button"
          id="add"
          class="add-btn"
          disabled={activeTab.items.length >= MAX_ITEMS}
          onclick={addItem}
        >
          + 할 일 추가
        </button>

        <p class="note">매일 하는 일이 아니면 달력에 굵은 글씨로 들어가요.</p>
      </div>

      <div class="field deco">
        <span class="label">달력 꾸미기</span>

        <label class="check-row" for="sticker">
          <input id="sticker" type="checkbox" bind:checked={tabs[activeIndex].sticker} onchange={markDirty} />
          <span>날짜마다 스티커 붙이는 점선 칸 넣기</span>
        </label>

        <div class="sub-field">
          <label class="sub-label" for="praise">메모 칸 문구</label>
          <input
            id="praise"
            type="text"
            maxlength="16"
            bind:value={tabs[activeIndex].praise}
            oninput={markDirty}
            placeholder="엄마의 칭찬 한마디"
            autocomplete="off"
          />
        </div>
      </div>
    </form>

    <section class="preview" aria-label={activeTab.layout === 'todo' ? '투두 리스트 미리보기' : '달력 미리보기'}>
      <div class="preview-bar">
        <div class="preview-bar-left">
          <button
            type="button"
            class="tool-btn panel-toggle"
            aria-pressed={panelCollapsed}
            onclick={() => (panelCollapsed = !panelCollapsed)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="1.5" y="2.5" width="13" height="11" rx="2" stroke="currentColor" stroke-width="1.4" />
              <line x1="6" y1="2.5" x2="6" y2="13.5" stroke="currentColor" stroke-width="1.4" />
            </svg>
            <span>{panelCollapsed ? '설정 열기' : '설정 접기'}</span>
          </button>

          <div class="mode-switch" role="group" aria-label="출력 형식 선택">
            <button
              type="button"
              class={['mode-btn', activeTab.layout !== 'todo' && 'active']}
              aria-pressed={activeTab.layout !== 'todo'}
              onclick={() => setTabLayout('calendar')}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <rect x="2" y="3" width="12" height="11" rx="1.8" stroke="currentColor" stroke-width="1.4" />
                <line x1="2" y1="6.5" x2="14" y2="6.5" stroke="currentColor" stroke-width="1.4" />
                <line x1="5.5" y1="1.8" x2="5.5" y2="4.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                <line x1="10.5" y1="1.8" x2="10.5" y2="4.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
              </svg>
              <span>달력형</span>
            </button>
            <button
              type="button"
              class={['mode-btn', activeTab.layout === 'todo' && 'active']}
              aria-pressed={activeTab.layout === 'todo'}
              onclick={() => setTabLayout('todo')}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2.5 4.5l1.2 1.2 2.2-2.2M2.5 8.5l1.2 1.2 2.2-2.2M2.5 12.5l1.2 1.2 2.2-2.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
                <line x1="8" y1="4.5" x2="13.5" y2="4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                <line x1="8" y1="8.5" x2="13.5" y2="8.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                <line x1="8" y1="12.5" x2="13.5" y2="12.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
              </svg>
              <span>투두 리스트</span>
            </button>
          </div>

          <span class="preview-hint">A4 가로 · 누르면 크게 볼 수 있어요</span>
        </div>

        <button type="button" class="tool-btn zoom-btn" onclick={openZoom}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" stroke="currentColor" stroke-width="1.5" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <path d="M7 5V9M5 7H9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
          <span>크게 보기</span>
        </button>
      </div>

      <div class="sheet-wrap">
        <button
          type="button"
          class="sheet"
          onclick={openZoom}
          aria-label="미리보기 크게 보기"
        >
          <canvas
            id="cal"
            bind:this={canvasEl}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            aria-label={`${activeTab.year}년 ${activeTab.month}월 ${activeTab.layout === 'todo' ? '투두 리스트' : '매일 체크 달력'} 미리보기`}
          ></canvas>
        </button>
      </div>

      {#if warningMessage}
        <p id="warn" class="warn" role="alert">{warningMessage}</p>
      {/if}

      <div class="actions">
        <button type="button" id="print" class="btn primary" onclick={handlePrint}>
          인쇄하기
        </button>
        <button type="button" id="pdf" class="btn" onclick={handleSavePdf}>
          PDF 저장
        </button>
        <button type="button" id="png" class="btn" onclick={handleSavePng}>
          사진 저장
        </button>
      </div>
    </section>
  </main>
</div>

{#if isZoomOpen}
  <div
    class="lightbox"
    role="dialog"
    aria-modal="true"
    aria-label={`${activeTab.year}년 ${activeTab.month}월 달력 크게 보기`}
  >
    <div class="lightbox-bar">
      <div class="lightbox-title">
        <strong>{getTabLabel(activeTab, activeIndex)} · {activeTab.year}년 {activeTab.month}월 미리보기</strong>
        <span class="lightbox-sub">확대하면 드래그해서 이동할 수 있어요</span>
      </div>

      <div class="lightbox-controls">
        <div class="zoom-group" role="group" aria-label="확대 배율 조절">
          <button
            type="button"
            class="lb-btn icon"
            onclick={zoomOut}
            disabled={!canZoomOut}
            aria-label="축소"
            title="축소 (-)"
          >
            −
          </button>
          <button
            type="button"
            class="lb-btn level"
            onclick={resetZoom}
            title="화면 맞춤 (0)"
          >
            {zoomLabel}
          </button>
          <button
            type="button"
            class="lb-btn icon"
            onclick={zoomIn}
            disabled={!canZoomIn}
            aria-label="확대"
            title="확대 (+)"
          >
            +
          </button>
        </div>

        <button type="button" class="lb-btn accent" onclick={handlePrint}>
          인쇄하기
        </button>

        <button
          type="button"
          class="lb-btn close"
          onclick={closeZoom}
          aria-label="닫기"
          title="닫기 (Esc)"
        >
          닫기
        </button>
      </div>
    </div>

    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div
      class={['lightbox-body', zoomLevel > 1 && 'pannable', isPanning && 'panning']}
      bind:this={lightboxBodyEl}
      onclick={handleLightboxBackdropClick}
      onpointerdown={handleLightboxPointerDown}
      onpointermove={handleLightboxPointerMove}
      onpointerup={handleLightboxPointerUp}
      onpointercancel={handleLightboxPointerUp}
    >
      <div class="lightbox-stage">
        <canvas
          bind:this={zoomCanvasEl}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          class="lightbox-canvas"
          style={`--zoom: ${zoomLevel}`}
          aria-label={`${activeTab.year}년 ${activeTab.month}월 매일 체크 달력 확대 미리보기`}
        ></canvas>
      </div>
    </div>
  </div>
{/if}

<div id="printArea" aria-hidden="true">
  {#if printSrc}
    <img src={printSrc} alt="인쇄용 매일 체크 달력" />
  {/if}
</div>

<style>
  .wrap {
    height: 100vh;
    width: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding-top: 12px;
    padding-bottom: 12px;
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }

  @supports (height: 100dvh) {
    .wrap {
      height: 100dvh;
    }
  }

  .inapp {
    background: #fff4d6;
    color: #5c4400;
    border-radius: 12px;
    padding: 12px 14px;
    font-size: 14px;
    margin-bottom: 16px;
  }

  .tab-bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
    flex-wrap: wrap;
  }

  .tab-list {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 auto;
    min-width: 0;
    overflow-x: auto;
    padding-block: 2px;
    scrollbar-width: thin;
  }

  .tab-item {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    height: 38px;
    padding: 0 6px 0 4px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    color: var(--ink);
    transition: background-color 0.15s, border-color 0.15s, color 0.15s;
  }

  .tab-item:not(.active):hover {
    background: var(--accent-soft);
    border-color: var(--accent);
  }

  .tab-item.active {
    background: var(--accent);
    border-color: var(--accent);
    color: #ffffff;
    box-shadow: 0 2px 8px rgba(29, 92, 88, 0.22);
  }

  .tab-select {
    height: 100%;
    padding: 0 10px;
    border: none;
    background: transparent;
    color: inherit;
    font-size: 14px;
    font-weight: 700;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 7px;
  }

  .tab-color-dot {
    width: 9px;
    height: 9px;
    border-radius: 999px;
    flex-shrink: 0;
    box-shadow: 0 0 0 1.5px rgba(255, 255, 255, 0.75);
  }

  .tab-icon {
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    opacity: 0.78;
    font-size: 16px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.12s, opacity 0.12s;
  }

  .tab-icon:hover {
    opacity: 1;
    background: rgba(255, 255, 255, 0.18);
  }

  .tab-item:not(.active) .tab-icon:hover {
    background: rgba(29, 92, 88, 0.12);
  }

  .tab-item:not(.active) .tab-icon.del:hover {
    background: #fbeceb;
    color: var(--sun);
  }

  .tab-rename-input {
    width: 120px;
    height: 28px;
    margin: 0 4px;
    padding: 0 8px;
    border: 1px solid rgba(255, 255, 255, 0.5);
    border-radius: 6px;
    background: #ffffff;
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 600;
  }

  .tab-rename-input:focus {
    outline: none;
    box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.4);
  }

  .tab-add {
    flex-shrink: 0;
    height: 38px;
    padding: 0 12px;
    border: 1.5px dashed var(--accent);
    border-radius: 10px;
    background: var(--paper);
    color: var(--accent);
    font-size: 13.5px;
    font-weight: 700;
    white-space: nowrap;
    transition: background-color 0.15s, opacity 0.15s;
  }

  .tab-add:hover:not(:disabled) {
    background: var(--accent-soft);
  }

  .tab-add:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .bar-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    flex-wrap: wrap;
  }

  .io-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    height: 38px;
    padding: 0 11px;
    border-radius: 10px;
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ink);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s;
  }

  .io-btn:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .transfer-notice {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
    padding: 8px 12px;
    border-radius: 10px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 13px;
    font-weight: 600;
  }

  .transfer-notice.error {
    background: #fbeceb;
    color: var(--sun);
  }

  .notice-close {
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font-size: 18px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .notice-close:hover {
    background: rgba(0, 0, 0, 0.08);
  }

  .save-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex-shrink: 0;
    height: 38px;
    padding: 0 14px;
    border-radius: 10px;
    background: var(--paper);
    border: 1.5px solid var(--accent);
    font-size: 13.5px;
    font-weight: 700;
    color: var(--accent);
    white-space: nowrap;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s, opacity 0.15s;
  }

  .save-btn:hover:not(:disabled) {
    background: var(--accent-soft);
  }

  .save-btn.dirty {
    background: var(--accent);
    color: #ffffff;
  }

  .save-btn.dirty:hover:not(:disabled) {
    background: #164945;
  }

  .save-btn.saved {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .save-btn.error {
    background: #fbeceb;
    border-color: var(--sun);
    color: var(--sun);
  }

  .save-btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .dirty-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #fde047;
    flex-shrink: 0;
  }

  .layout {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(300px, 340px) minmax(0, 1fr);
    gap: 16px;
    align-items: stretch;
    overflow: hidden;
  }

  .layout.panel-collapsed {
    grid-template-columns: minmax(0, 1fr);
  }

  .layout.panel-collapsed .panel {
    display: none;
  }

  .panel {
    height: 100%;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 16px 16px 24px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .label {
    font-size: 15px;
    font-weight: 700;
    color: var(--ink);
  }

  .sub-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 4px;
  }

  .sub-label {
    font-size: 14px;
    font-weight: 500;
    color: var(--ink);
  }

  .panel input[type='text'] {
    width: 100%;
    height: 46px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    font-size: 16px;
    background: var(--paper);
    color: var(--ink);
    transition: border-color 0.15s, box-shadow 0.15s;
  }

  .panel input[type='text']::placeholder {
    color: #9aa5b1;
  }

  .panel input[type='text']:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(29, 92, 88, 0.14);
  }

  .color-swatches {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 7px;
  }

  .swatch {
    width: 100%;
    aspect-ratio: 1;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 999px;
    background: var(--swatch);
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);
    transition: transform 0.12s, box-shadow 0.12s;
  }

  .swatch:hover {
    transform: scale(1.1);
  }

  .swatch.selected {
    box-shadow:
      0 0 0 2px #ffffff,
      0 0 0 4px var(--swatch);
    transform: scale(1.06);
  }

  .color-input-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 2px;
  }

  .color-picker-wrap {
    position: relative;
    width: 44px;
    height: 42px;
    flex-shrink: 0;
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
    cursor: pointer;
    background: var(--paper);
    padding: 4px;
    display: flex;
  }

  .color-picker-wrap:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(29, 92, 88, 0.14);
  }

  .color-native {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    border: none;
    padding: 0;
  }

  .color-preview {
    width: 100%;
    height: 100%;
    border-radius: 6px;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);
  }

  .color-input-row input[type='text'] {
    height: 42px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 15px;
    letter-spacing: 0.03em;
  }

  .month {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .month button {
    width: 44px;
    height: 44px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    color: var(--ink);
    font-size: 22px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.15s, border-color 0.15s;
  }

  .month button:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .month output {
    font-size: 20px;
    font-weight: 800;
    color: var(--ink);
    letter-spacing: -0.01em;
  }

  .items-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .items-head small {
    font-size: 13px;
    color: var(--sub);
  }

  .item-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .add-btn {
    width: 100%;
    height: 46px;
    border: 1.5px dashed var(--accent);
    border-radius: 12px;
    background: var(--paper);
    color: var(--accent);
    font-size: 15px;
    font-weight: 700;
    transition: background-color 0.15s, opacity 0.15s;
  }

  .add-btn:hover:not(:disabled) {
    background: var(--accent-soft);
  }

  .add-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .check-row {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    color: var(--ink);
    cursor: pointer;
    user-select: none;
  }

  .check-row input[type='checkbox'] {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
    flex-shrink: 0;
  }

  .note {
    margin: 0;
    font-size: 13px;
    color: var(--sub);
    line-height: 1.5;
  }

  .preview {
    height: 100%;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .preview-bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .preview-bar-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .preview-hint {
    font-size: 13px;
    color: var(--sub);
  }

  .tool-btn {
    height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--paper);
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
    transition: background-color 0.15s, border-color 0.15s, color 0.15s;
  }

  .tool-btn:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }

  .tool-btn.zoom-btn {
    border-color: var(--accent);
    color: var(--accent);
  }

  .mode-switch {
    display: inline-flex;
    align-items: center;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    gap: 2px;
  }

  .mode-btn {
    height: 28px;
    padding: 0 10px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--sub);
    font-size: 13px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    transition: background-color 0.15s, color 0.15s;
  }

  .mode-btn:hover:not(.active) {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .mode-btn.active {
    background: var(--accent);
    color: #ffffff;
    font-weight: 700;
  }

  .sheet-wrap {
    flex: 1;
    min-height: 0;
    min-width: 0;
    container-type: size;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4px;
    overflow: hidden;
  }

  .sheet {
    display: block;
    width: min(100%, calc((100vh - 170px) * 297 / 210));
    max-width: 100%;
    max-height: 100%;
    aspect-ratio: 297 / 210;
    padding: 0;
    border: none;
    text-align: left;
    background: #ffffff;
    border-radius: 6px;
    box-shadow:
      0 1px 2px rgba(20, 40, 38, 0.08),
      0 8px 24px rgba(20, 40, 38, 0.1);
    overflow: hidden;
    cursor: zoom-in;
    transition: box-shadow 0.18s ease, transform 0.18s ease;
  }

  @supports (width: 1cqw) {
    .sheet {
      width: min(100cqw, calc(100cqh * 297 / 210));
    }
  }

  .sheet:hover {
    box-shadow:
      0 2px 4px rgba(20, 40, 38, 0.12),
      0 12px 30px rgba(20, 40, 38, 0.16);
  }

  .sheet:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }

  #cal {
    display: block;
    width: 100%;
    height: 100%;
  }

  .warn {
    flex-shrink: 0;
    margin: 0;
    font-size: 13.5px;
    font-weight: 500;
    color: var(--sun);
    line-height: 1.4;
  }

  .actions {
    flex-shrink: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .btn {
    height: 44px;
    border-radius: 11px;
    border: 1.5px solid var(--accent);
    background: var(--paper);
    color: var(--accent);
    font-size: 15px;
    font-weight: 700;
    transition: background-color 0.15s, transform 0.05s;
  }

  .btn:hover {
    background: var(--accent-soft);
  }

  .btn:active {
    transform: translateY(1px);
  }

  .btn.primary {
    background: var(--accent);
    color: #ffffff;
  }

  .btn.primary:hover {
    background: #164945;
  }

  /* Fullscreen zoom lightbox */
  .lightbox {
    position: fixed;
    inset: 0;
    z-index: 100;
    background: rgba(15, 24, 23, 0.86);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    display: flex;
    flex-direction: column;
  }

  .lightbox-bar {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 20px;
    background: rgba(15, 24, 23, 0.92);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    color: #ffffff;
    flex-wrap: wrap;
  }

  .lightbox-title {
    display: flex;
    align-items: baseline;
    gap: 10px;
  }

  .lightbox-title strong {
    font-size: 16px;
    font-weight: 700;
  }

  .lightbox-sub {
    font-size: 13px;
    color: rgba(255, 255, 255, 0.7);
  }

  .lightbox-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .zoom-group {
    display: inline-flex;
    align-items: center;
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 10px;
    overflow: hidden;
  }

  .lb-btn {
    height: 36px;
    padding: 0 12px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.1);
    color: #ffffff;
    font-size: 13.5px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.15s, opacity 0.15s;
  }

  .lb-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.2);
  }

  .lb-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .zoom-group .lb-btn {
    border: none;
    border-radius: 0;
    background: transparent;
  }

  .zoom-group .lb-btn.icon {
    width: 36px;
    padding: 0;
    font-size: 18px;
    line-height: 1;
  }

  .zoom-group .lb-btn.level {
    min-width: 78px;
    border-left: 1px solid rgba(255, 255, 255, 0.16);
    border-right: 1px solid rgba(255, 255, 255, 0.16);
  }

  .lb-btn.accent {
    background: var(--accent);
    border-color: var(--accent);
  }

  .lb-btn.accent:hover {
    background: #164945;
  }

  .lightbox-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    display: flex;
    padding: 20px;
  }

  .lightbox-body.pannable {
    cursor: grab;
  }

  .lightbox-body.panning {
    cursor: grabbing;
    user-select: none;
  }

  .lightbox-stage {
    margin: auto;
    flex-shrink: 0;
  }

  .lightbox-canvas {
    display: block;
    width: calc(min(calc(100vw - 40px), calc((100vh - 104px) * 297 / 210)) * var(--zoom, 1));
    height: auto;
    aspect-ratio: 297 / 210;
    background: #ffffff;
    border-radius: 6px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.4);
  }

  @supports (height: 100dvh) {
    .lightbox-canvas {
      width: calc(min(calc(100vw - 40px), calc((100dvh - 104px) * 297 / 210)) * var(--zoom, 1));
    }
  }

  @media (max-width: 1024px) {
    .wrap {
      height: auto;
      overflow: visible;
      padding-bottom: 100px;
    }

    .layout,
    .layout.panel-collapsed {
      flex: none;
      overflow: visible;
      grid-template-columns: minmax(0, 1fr);
    }

    .layout.panel-collapsed .panel {
      display: flex;
    }

    .panel {
      height: auto;
      overflow: visible;
      padding-bottom: 16px;
    }

    .panel-toggle {
      display: none;
    }

    .preview {
      height: auto;
      overflow: visible;
    }

    .sheet-wrap {
      flex: none;
      container-type: normal;
      padding: 0;
      overflow: visible;
    }

    .sheet {
      width: 100%;
      max-height: none;
    }

    #cal {
      width: 100%;
      height: auto;
      aspect-ratio: 297 / 210;
    }

    .btn {
      height: 50px;
    }
  }

  @media (max-width: 900px) {
    .wrap {
      padding-left: max(16px, env(safe-area-inset-left, 0px));
      padding-right: max(16px, env(safe-area-inset-right, 0px));
    }

    .tab-bar {
      gap: 8px;
    }

    .actions {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 5;
      padding: 10px 16px calc(10px + env(safe-area-inset-bottom, 0px));
      background: color-mix(in srgb, var(--ground) 92%, transparent);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border-top: 1px solid var(--line);
    }

    .lightbox-bar {
      padding: 10px 12px;
    }

    .lightbox-sub {
      display: none;
    }

    .lightbox-body {
      padding: 12px;
    }
  }
</style>
