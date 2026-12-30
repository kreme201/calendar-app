<script>
  import { DAY_LABELS, PRESETS, WEEK_ORDER, daysEqual } from '../lib/storage.js';

  let { item, index, onRemove, onChange } = $props();

  function handleTextInput(e) {
    item.text = e.currentTarget.value;
    onChange?.();
  }

  function toggleDay(dayIdx) {
    item.days[dayIdx] = !item.days[dayIdx];
    onChange?.();
  }

  function applyPreset(presetDays) {
    for (let i = 0; i < 7; i++) {
      item.days[i] = presetDays[i];
    }
    onChange?.();
  }
</script>

<div class="item">
  <div class="item-head">
    <span class="item-no" aria-hidden="true">{index + 1}</span>
    <input
      id={`item-${index}`}
      type="text"
      maxlength="14"
      value={item.text}
      oninput={handleTextInput}
      placeholder="예) 영어 듣기 30분"
      aria-label={`${index + 1}번 할 일`}
    />
    <button
      type="button"
      class="del"
      onclick={() => onRemove?.(index)}
      aria-label={`${index + 1}번 할 일 지우기`}
      title="지우기"
    >
      ×
    </button>
  </div>

  <div class="days">
    {#each WEEK_ORDER as dow}
      <button
        type="button"
        class={['day', dow === 0 && 'sun', dow === 6 && 'sat']}
        aria-label={`${index + 1}번 할 일 ${DAY_LABELS[dow]}`}
        aria-pressed={item.days[dow]}
        onclick={() => toggleDay(dow)}
      >
        {DAY_LABELS[dow]}
      </button>
    {/each}
  </div>

  <div class="presets">
    {#each PRESETS as preset}
      <button
        type="button"
        class={['preset', daysEqual(item.days, preset.days) && 'on']}
        aria-pressed={daysEqual(item.days, preset.days)}
        onclick={() => applyPreset(preset.days)}
      >
        {preset.label}
      </button>
    {/each}
  </div>
</div>

<style>
  .item {
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: var(--paper);
  }

  .item-head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .item-no {
    width: 24px;
    height: 24px;
    border-radius: 999px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 12.5px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .item-head input {
    flex: 1;
    min-width: 0;
    height: 40px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    font-size: 14.5px;
    background: var(--paper);
    color: var(--ink);
    transition: border-color 0.15s, box-shadow 0.15s;
  }

  .item-head input::placeholder {
    color: #9aa5b1;
  }

  .item-head input:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgba(29, 92, 88, 0.14);
  }

  .del {
    width: 30px;
    height: 30px;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--sub);
    font-size: 20px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: background-color 0.15s, color 0.15s;
  }

  .del:hover {
    background: #fbeceb;
    color: var(--sun);
  }

  .days {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 5px;
  }

  .day {
    height: 36px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--paper);
    color: var(--ink);
    font-size: 13.5px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    transition: background-color 0.12s, border-color 0.12s, color 0.12s;
  }

  .day.sun {
    color: var(--sun);
  }

  .day.sat {
    color: var(--sat);
  }

  .day:hover {
    background: var(--accent-soft);
  }

  .day[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: #ffffff;
  }

  .presets {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 4px;
  }

  .preset {
    height: 30px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--paper);
    color: var(--sub);
    font-size: 12px;
    font-weight: 500;
    padding: 0 2px;
    white-space: nowrap;
    transition: background-color 0.12s, border-color 0.12s, color 0.12s;
  }

  .preset:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .preset.on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--accent-soft);
    font-weight: 700;
  }
</style>
