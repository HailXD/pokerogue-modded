import { audioManager } from "#app/global-audio-manager";
import { globalScene } from "#app/global-scene";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { allAbilities, allBiomes, allMoves } from "#data/data-lists";
import { getLevelTotalExp } from "#data/exp";
import { Gender } from "#data/gender";
import { getNatureName } from "#data/nature";
import { getPokeballName } from "#data/pokeball";
import { getTerrainName, TerrainType } from "#data/terrain";
import { AbilityAttr } from "#enums/ability-attr";
import { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { DexAttr } from "#enums/dex-attr";
import { ModifierTier } from "#enums/modifier-tier";
import { MoveId } from "#enums/move-id";
import { Nature } from "#enums/nature";
import { Passive } from "#enums/passive";
import { PokeballType } from "#enums/pokeball";
import { PokemonType } from "#enums/pokemon-type";
import type { BattleStat, PermanentStat } from "#enums/stat";
import { BATTLE_STATS, getStatKey, PERMANENT_STATS } from "#enums/stat";
import type { ValidStatusEffect } from "#enums/status-effect";
import { StatusEffect } from "#enums/status-effect";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import { WeatherType } from "#enums/weather-type";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { getLuckString, getPartyLuckValue, type ModifierType, setPartyLuckValue } from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import type { Variant } from "#sprites/variant";
import { achvs } from "#system/achv";
import type { StarterSpeciesId } from "#types/starter-species-id";
import type { EnemyBattleInfo } from "#ui/enemy-battle-info";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import { getBiomeName, getShinyDescriptor } from "#utils/common";
import { getEnumValues } from "#utils/enums";
import { getPokemonTypeLocaleKey } from "#utils/i18n";
import { toCamelCase, toTitleCase } from "#utils/strings";
import i18next from "i18next";
import Phaser from "phaser";

const VIEWPORT_MARGIN = 8;
const PANEL_GAP = 5;
const MOBILE_BREAKPOINT = 560;
const HOVER_OPEN_DELAY = 95;
const HOVER_CLOSE_DELAY = 150;
const RENDER_CHUNK_SIZE = 100;
const AUTO_SEARCH_THRESHOLD = 10;
const TEXT_HIT_PAD = 10;
const MAX_IV = 31;
const MAX_LEVEL = 100000;
const CLASSIC_LAST_WAVE = 200;
const DAILY_LAST_WAVE = 50;
const ENDLESS_LAST_WAVE = 5850;
const MAX_STAGE = 6;
const MIN_STAGE = -6;
const MAX_PP_UP = 3;
const MAX_FRIENDSHIP = 255;
const MAX_SAFE_COUNT = 999999999;
const ROOT_ID = "modMenuRoot";

const STATUS_CYCLE: readonly StatusEffect[] = [
  StatusEffect.NONE,
  StatusEffect.PARALYSIS,
  StatusEffect.SLEEP,
  StatusEffect.FREEZE,
  StatusEffect.BURN,
  StatusEffect.POISON,
  StatusEffect.TOXIC,
];

const TERA_TYPES: readonly PokemonType[] = [
  PokemonType.NORMAL,
  PokemonType.FIRE,
  PokemonType.WATER,
  PokemonType.GRASS,
  PokemonType.ELECTRIC,
  PokemonType.ICE,
  PokemonType.FIGHTING,
  PokemonType.POISON,
  PokemonType.GROUND,
  PokemonType.FLYING,
  PokemonType.PSYCHIC,
  PokemonType.BUG,
  PokemonType.ROCK,
  PokemonType.GHOST,
  PokemonType.DRAGON,
  PokemonType.DARK,
  PokemonType.STEEL,
  PokemonType.FAIRY,
  PokemonType.STELLAR,
];

const SHINY_OPTIONS: readonly { label: string; shiny: boolean; variant: Variant }[] = [
  { label: "Normal", shiny: false, variant: 0 },
  { label: "* Tier 1 Shiny", shiny: true, variant: 0 },
  { label: "** Tier 2 Rare", shiny: true, variant: 1 },
  { label: "*** Tier 3 Epic", shiny: true, variant: 2 },
];

const $ = <E extends Element = HTMLElement>(sel: string, parent: ParentNode = document): E | null =>
  parent.querySelector<E>(sel);

const $$ = <E extends Element = HTMLElement>(sel: string, parent: ParentNode = document): E[] =>
  Array.from(parent.querySelectorAll<E>(sel));

export interface InlinePoint {
  x: number;
  y: number;
}

export interface InlineStepChip {
  label: string;
  delta?: number | undefined;
  setValue?: number | undefined;
  action?: (() => number | undefined) | undefined;
}

export interface InlineNumberConfig {
  pos: InlinePoint;
  title: string;
  value: number | (() => number);
  min?: number | undefined;
  max?: number | undefined;
  steps?: InlineStepChip[] | undefined;
  liveSteps?: boolean | undefined;
  onChange: (value: number) => void;
}

export interface InlineTextConfig {
  pos: InlinePoint;
  title: string;
  value: string | (() => string);
  maxLength?: number | undefined;
  onReset?: (() => string) | undefined;
  onChange: (value: string) => void;
}

export type InlineSubmenuSpec =
  | { kind: "menu"; config: Omit<InlineMenuConfig, "pos"> }
  | { kind: "number"; config: Omit<InlineNumberConfig, "pos"> }
  | { kind: "text"; config: Omit<InlineTextConfig, "pos"> };

export interface InlineMenuItem {
  label: string | (() => string);
  rightText?: string | (() => string) | undefined;
  style?: TextStyle | (() => TextStyle) | undefined;
  tone?: "gold" | "green" | "pink" | "blue" | "purple" | undefined;
  searchKey?: string | undefined;
  keepOpen?: boolean | undefined;
  children?: InlineMenuItem[] | (() => InlineMenuItem[]) | undefined;
  submenu?: (() => InlineSubmenuSpec | null) | undefined;
  onSelect?: ((pos: InlinePoint) => void) | undefined;
}

export interface InlineMenuConfig {
  pos: InlinePoint;
  title?: string | undefined;
  searchable?: boolean | undefined;
  keepOpen?: boolean | undefined;
  width?: number | undefined;
  items: InlineMenuItem[];
}

interface PanelLevel {
  el: HTMLDivElement;
  anchorRow: HTMLElement | null;
  refresh: () => void;
  stepKey?: ((delta: number) => void) | undefined;
  commitKey?: (() => void) | undefined;
  expandKey?: (() => void) | undefined;
}

function styleToToneClass(
  style?: TextStyle,
  explicitTone?: InlineMenuItem["tone"],
): string {
  if (explicitTone) {
    return `mm-tone-${explicitTone}`;
  }
  switch (style) {
    case TextStyle.SUMMARY_GOLD:
    case TextStyle.MONEY:
      return "mm-tone-gold";
    case TextStyle.SUMMARY_GREEN:
      return "mm-tone-green";
    case TextStyle.SUMMARY_PINK:
    case TextStyle.PARTY_RED:
      return "mm-tone-pink";
    case TextStyle.SUMMARY_BLUE:
    case TextStyle.SETTINGS_VALUE:
      return "mm-tone-blue";
    default:
      return "";
  }
}

function tierToTone(tier?: ModifierTier): InlineMenuItem["tone"] {
  switch (tier) {
    case ModifierTier.GREAT:
      return "blue";
    case ModifierTier.ULTRA:
    case ModifierTier.LUXURY:
      return "gold";
    case ModifierTier.ROGUE:
      return "pink";
    case ModifierTier.MASTER:
      return "purple";
    default:
      return undefined;
  }
}

function resolveLabel(item: InlineMenuItem): string {
  return typeof item.label === "function" ? item.label() : item.label;
}

function resolveRight(item: InlineMenuItem): string {
  if (item.rightText === undefined) {
    return "";
  }
  return typeof item.rightText === "function" ? item.rightText() : item.rightText;
}

function resolveStyle(item: InlineMenuItem): TextStyle | undefined {
  return typeof item.style === "function" ? item.style() : item.style;
}

function resolveSubmenu(item: InlineMenuItem): InlineSubmenuSpec | null {
  if (item.submenu) {
    return item.submenu();
  }
  if (item.children) {
    const items = typeof item.children === "function" ? item.children() : item.children;
    if (!items.length) {
      return null;
    }
    return {
      kind: "menu",
      config: {
        title: resolveLabel(item),
        searchable: items.length > AUTO_SEARCH_THRESHOLD,
        keepOpen: true,
        items,
      },
    };
  }
  return null;
}

function hasSubmenu(item: InlineMenuItem): boolean {
  return Boolean(item.submenu || item.children);
}

export function getScaledPointer(pointer?: Phaser.Input.Pointer): InlinePoint {
  const activePointer = pointer ?? globalScene.game.input.activePointer;
  const scaleX = globalScene.game.canvas.width / globalScene.scaledCanvas.width;
  const scaleY = globalScene.game.canvas.height / globalScene.scaledCanvas.height;
  return {
    x: Math.round(activePointer.x / scaleX),
    y: Math.round(activePointer.y / scaleY),
  };
}

export function bindModTap<T extends Phaser.GameObjects.GameObject>(
  target: T,
  handler: (pos: InlinePoint, pointer: Phaser.Input.Pointer) => void,
  hitArea?: Phaser.Geom.Rectangle,
): T {
  if (hitArea) {
    target.setInteractive(hitArea, Phaser.Geom.Rectangle.Contains);
  } else if (!target.input) {
    target.setInteractive();
  }
  target.off("pointerdown", undefined, target);
  target.on(
    "pointerdown",
    (pointer: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
      event?.stopPropagation();
      globalScene.ui?.hideTooltip();
      handler(getScaledPointer(pointer), pointer);
    },
    target,
  );
  return target;
}

export function bindTextTap(
  textObj: Phaser.GameObjects.Text,
  handler: (pos: InlinePoint, pointer: Phaser.Input.Pointer) => void,
): Phaser.GameObjects.Text {
  const refreshHitArea = () => {
    const w = Math.max(textObj.width, 16) + TEXT_HIT_PAD * 2;
    const h = Math.max(textObj.height, 16) + TEXT_HIT_PAD * 2;
    if (textObj.input?.hitArea instanceof Phaser.Geom.Rectangle) {
      textObj.input.hitArea.setTo(-TEXT_HIT_PAD, -TEXT_HIT_PAD, w, h);
    } else {
      textObj.setInteractive(new Phaser.Geom.Rectangle(-TEXT_HIT_PAD, -TEXT_HIT_PAD, w, h), Phaser.Geom.Rectangle.Contains);
    }
  };
  refreshHitArea();
  const origSetText = textObj.setText.bind(textObj);
  if (!(textObj as unknown as { _modTextWrapped?: boolean })._modTextWrapped) {
    (textObj as unknown as { _modTextWrapped?: boolean })._modTextWrapped = true;
    textObj.setText = (value: string | string[]) => {
      const res = origSetText(value);
      refreshHitArea();
      return res;
    };
  }
  return bindModTap(textObj, handler);
}

class InlineModManager {
  private rootEl: HTMLDivElement | null = null;
  private levels: PanelLevel[] = [];
  private hoverTimer: ReturnType<typeof setTimeout> | null = null;
  private domBound = false;
  private rootPos: InlinePoint = { x: 160, y: 90 };

  public isOpen(): boolean {
    return this.levels.length > 0 && Boolean(this.rootEl?.classList.contains("open"));
  }

  private clearHoverTimer(): void {
    if (this.hoverTimer !== null) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
    }
  }

  private ensureRoot(): HTMLDivElement | null {
    if (typeof document === "undefined") {
      return null;
    }
    if (!this.rootEl || !document.body.contains(this.rootEl)) {
      let el = $<HTMLDivElement>(`#${ROOT_ID}`);
      if (!el) {
        el = document.createElement("div");
        el.id = ROOT_ID;
        document.body.appendChild(el);
      }
      this.rootEl = el;
    }

    if (!this.domBound && typeof window !== "undefined") {
      this.domBound = true;
      window.addEventListener(
        "contextmenu",
        e => {
          if (e.target === globalScene?.game?.canvas || this.isOpen()) {
            e.preventDefault();
          }
        },
        true,
      );

      window.addEventListener(
        "keydown",
        e => {
          if (!this.isOpen() || e.isComposing) {
            return;
          }
          const top = this.levels.at(-1);
          const isInput = e.target instanceof HTMLInputElement;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.close(false);
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (top?.stepKey) {
              e.preventDefault();
              e.stopImmediatePropagation();
              const dir = e.key === "ArrowDown" ? 1 : -1;
              top.stepKey(dir * (e.shiftKey ? 10 : 1));
              return;
            }
          }
          if (e.key === "Enter") {
            if (top?.commitKey) {
              e.preventDefault();
              e.stopImmediatePropagation();
              top.commitKey();
              return;
            }
          }
          if (e.key === "ArrowRight" && (!isInput || !(e.target as HTMLInputElement).value)) {
            if (top?.expandKey) {
              e.preventDefault();
              e.stopImmediatePropagation();
              top.expandKey();
              return;
            }
          }
          if (e.key === "ArrowLeft" && this.levels.length > 1 && (!isInput || !(e.target as HTMLInputElement).value)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.trimLevels(this.levels.length - 1);
            return;
          }
          e.stopImmediatePropagation();
        },
        true,
      );

      window.addEventListener(
        "keyup",
        e => {
          if (this.isOpen()) {
            e.stopImmediatePropagation();
          }
        },
        true,
      );

      window.addEventListener("resize", () => {
        if (this.isOpen()) {
          this.repositionAll();
        }
      });
    }

    return this.rootEl;
  }

  private toClientPoint(pos: InlinePoint): { x: number; y: number } {
    const canvas = globalScene?.game?.canvas;
    const scaled = globalScene?.scaledCanvas;
    if (!canvas || !scaled) {
      return { x: pos.x, y: pos.y };
    }
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.round(rect.left + (pos.x / scaled.width) * rect.width),
      y: Math.round(rect.top + (pos.y / scaled.height) * rect.height),
    };
  }

  public close(commit = false): void {
    this.clearHoverTimer();
    if (!this.levels.length) {
      return;
    }
    const top = this.levels.at(-1);
    const commitFn = commit ? top?.commitKey : undefined;
    this.levels = [];
    if (this.rootEl) {
      this.rootEl.classList.remove("open");
      this.rootEl.innerHTML = "";
    }
    if (commitFn) {
      commitFn();
    }
  }

  public processInput(button: Button): boolean {
    if (!this.isOpen()) {
      return false;
    }
    const top = this.levels.at(-1);
    switch (button) {
      case Button.CANCEL:
        if (this.levels.length > 1) {
          this.trimLevels(this.levels.length - 1);
        } else {
          this.close(false);
        }
        break;
      case Button.ACTION:
      case Button.SUBMIT:
        top?.commitKey?.();
        break;
      case Button.UP:
        top?.stepKey?.(-1);
        break;
      case Button.DOWN:
        top?.stepKey?.(1);
        break;
      case Button.LEFT:
        if (this.levels.length > 1) {
          this.trimLevels(this.levels.length - 1);
        }
        break;
      case Button.RIGHT:
        top?.expandKey?.();
        break;
    }
    return true;
  }

  private resetRoot(pos: InlinePoint): HTMLDivElement | null {
    const root = this.ensureRoot();
    if (!root) {
      return null;
    }
    this.clearHoverTimer();
    this.levels = [];
    this.rootPos = pos;
    root.innerHTML = "";
    const backdrop = document.createElement("div");
    backdrop.className = "mm-backdrop";
    const stopAndClose = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      this.close(false);
    };
    backdrop.addEventListener("pointerdown", stopAndClose);
    backdrop.addEventListener("contextmenu", stopAndClose);
    root.appendChild(backdrop);
    root.classList.add("open");
    return root;
  }

  private trimLevels(keepCount: number): void {
    this.clearHoverTimer();
    while (this.levels.length > keepCount) {
      const removed = this.levels.pop();
      removed?.anchorRow?.classList.remove("expanded");
      removed?.el.remove();
    }
    const parent = this.levels.at(-1);
    if (parent) {
      for (const row of $$(".mm-row.expanded", parent.el)) {
        row.classList.remove("expanded");
      }
    }
  }

  private refreshAll(): void {
    for (const lvl of this.levels) {
      lvl.refresh();
    }
  }

  private repositionAll(): void {
    for (let i = 0; i < this.levels.length; i++) {
      this.positionLevel(i);
    }
  }

  private positionLevel(depth: number): void {
    const lvl = this.levels[depth];
    if (!lvl) {
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = lvl.el.getBoundingClientRect();
    const w = rect.width || 240;
    const h = rect.height || 180;

    if (depth === 0 || !lvl.anchorRow || !this.levels[depth - 1]) {
      const pt = this.toClientPoint(this.rootPos);
      const left = Phaser.Math.Clamp(pt.x, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - w - VIEWPORT_MARGIN));
      const top = Phaser.Math.Clamp(pt.y, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vh - h - VIEWPORT_MARGIN));
      lvl.el.style.left = `${left}px`;
      lvl.el.style.top = `${top}px`;
      return;
    }

    const parentRect = this.levels[depth - 1].el.getBoundingClientRect();
    const rowRect = lvl.anchorRow.getBoundingClientRect();

    if (vw < MOBILE_BREAKPOINT) {
      const left = Phaser.Math.Clamp(
        parentRect.left + 10,
        VIEWPORT_MARGIN,
        Math.max(VIEWPORT_MARGIN, vw - w - VIEWPORT_MARGIN),
      );
      const top = Phaser.Math.Clamp(
        parentRect.top + 10,
        VIEWPORT_MARGIN,
        Math.max(VIEWPORT_MARGIN, vh - h - VIEWPORT_MARGIN),
      );
      lvl.el.style.left = `${left}px`;
      lvl.el.style.top = `${top}px`;
      return;
    }

    let left = parentRect.right + PANEL_GAP;
    if (left + w > vw - VIEWPORT_MARGIN) {
      const flipped = parentRect.left - PANEL_GAP - w;
      left = flipped >= VIEWPORT_MARGIN
        ? flipped
        : Phaser.Math.Clamp(left, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, vw - w - VIEWPORT_MARGIN));
    }
    const top = Phaser.Math.Clamp(
      rowRect.top - 6,
      VIEWPORT_MARGIN,
      Math.max(VIEWPORT_MARGIN, vh - h - VIEWPORT_MARGIN),
    );
    lvl.el.style.left = `${left}px`;
    lvl.el.style.top = `${top}px`;
  }

  private createPanelShell(title: string | undefined, depth: number): HTMLDivElement {
    const panel = document.createElement("div");
    panel.className = "mm-panel";
    for (const evt of ["pointerdown", "mousedown", "mouseup", "click", "wheel", "contextmenu"] as const) {
      panel.addEventListener(evt, e => {
        e.stopPropagation();
        if (evt === "contextmenu") {
          e.preventDefault();
        }
      });
    }
    panel.addEventListener("pointerenter", () => {
      this.clearHoverTimer();
    });

    if (title || depth > 0) {
      const header = document.createElement("div");
      header.className = "mm-header";
      const leftWrap = document.createElement("div");
      leftWrap.className = "mm-header-left";

      if (depth > 0) {
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "mm-icon-btn";
        backBtn.textContent = "<";
        backBtn.addEventListener("click", () => {
          this.trimLevels(depth);
        });
        leftWrap.appendChild(backBtn);
      }

      const titleSpan = document.createElement("span");
      titleSpan.className = "mm-title";
      titleSpan.textContent = title || "Menu";
      leftWrap.appendChild(titleSpan);
      header.appendChild(leftWrap);

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "mm-icon-btn";
      closeBtn.textContent = "X";
      closeBtn.addEventListener("click", () => {
        this.close(false);
      });
      header.appendChild(closeBtn);

      panel.appendChild(header);
    }

    return panel;
  }

  private mountMenuLevel(
    config: Omit<InlineMenuConfig, "pos">,
    depth: number,
    anchorRow: HTMLElement | null,
  ): void {
    const root = this.ensureRoot();
    if (!root || !config.items.length) {
      return;
    }
    this.trimLevels(depth);
    anchorRow?.classList.add("expanded");

    const panel = this.createPanelShell(config.title, depth);
    const searchable = config.searchable ?? config.items.length > AUTO_SEARCH_THRESHOLD;
    const persistent = config.keepOpen ?? depth > 0;

    let searchInput: HTMLInputElement | null = null;
    if (searchable) {
      const searchWrap = document.createElement("div");
      searchWrap.className = "mm-search-wrap";
      searchInput = document.createElement("input");
      searchInput.type = "text";
      searchInput.className = "mm-input";
      searchInput.placeholder = "Search...";
      searchInput.autocomplete = "off";
      searchInput.spellcheck = false;
      searchWrap.appendChild(searchInput);
      panel.appendChild(searchWrap);
    }

    const listEl = document.createElement("div");
    listEl.className = "mm-list";
    panel.appendChild(listEl);

    let filtered: InlineMenuItem[] = config.items;
    let renderedCount = 0;
    let activeIdx = Math.max(
      0,
      filtered.findIndex(it => resolveRight(it) === "*"),
    );
    const rowEntries: { item: InlineMenuItem; row: HTMLButtonElement; labelEl: HTMLSpanElement; valEl: HTMLSpanElement }[] = [];

    const updateRowVisual = (entry: (typeof rowEntries)[number], idx: number) => {
      const { item, row, labelEl, valEl } = entry;
      labelEl.textContent = resolveLabel(item);
      valEl.textContent = resolveRight(item);
      const toneClass = styleToToneClass(resolveStyle(item), item.tone);
      row.className = "mm-row";
      if (toneClass) {
        row.classList.add(toneClass);
      }
      if (idx === activeIdx) {
        row.classList.add("active");
      }
      if (this.levels[depth + 1]?.anchorRow === row) {
        row.classList.add("expanded");
      }
    };

    const openChildForRow = (item: InlineMenuItem, row: HTMLButtonElement) => {
      const spec = resolveSubmenu(item);
      if (!spec) {
        return false;
      }
      if (this.levels[depth + 1]?.anchorRow === row) {
        return true;
      }
      this.mountSubmenuSpec(spec, depth + 1, row);
      return true;
    };

    const activateItem = (item: InlineMenuItem, row: HTMLButtonElement, pointerType?: string) => {
      const childAvailable = hasSubmenu(item);
      if (childAvailable) {
        const alreadyExpanded = this.levels[depth + 1]?.anchorRow === row;
        if (!alreadyExpanded || pointerType !== "mouse" || !item.onSelect) {
          openChildForRow(item, row);
          return;
        }
      }

      if (!item.onSelect) {
        return;
      }

      globalScene.ui?.playSelect();
      const shouldKeepOpen = item.keepOpen ?? persistent;
      if (shouldKeepOpen) {
        item.onSelect(this.rootPos);
        this.refreshAll();
      } else {
        this.close(false);
        item.onSelect(this.rootPos);
      }
    };

    const appendChunk = (targetCount: number) => {
      const limit = Math.min(filtered.length, targetCount);
      for (let i = renderedCount; i < limit; i++) {
        const item = filtered[i];
        const idx = i;
        const row = document.createElement("button");
        row.type = "button";
        row.className = "mm-row";

        const labelEl = document.createElement("span");
        labelEl.className = "mm-row-label";
        row.appendChild(labelEl);

        const rightWrap = document.createElement("span");
        rightWrap.className = "mm-row-right";
        const valEl = document.createElement("span");
        rightWrap.appendChild(valEl);

        if (hasSubmenu(item)) {
          const chev = document.createElement("span");
          chev.className = "mm-chevron";
          chev.textContent = ">";
          rightWrap.appendChild(chev);
        }
        row.appendChild(rightWrap);

        const entry = { item, row, labelEl, valEl };
        rowEntries.push(entry);
        updateRowVisual(entry, idx);

        row.addEventListener("pointerenter", e => {
          if (e.pointerType !== "mouse") {
            return;
          }
          activeIdx = idx;
          for (let r = 0; r < rowEntries.length; r++) {
            rowEntries[r].row.classList.toggle("active", r === activeIdx);
          }
          this.clearHoverTimer();
          if (hasSubmenu(item)) {
            this.hoverTimer = setTimeout(() => {
              if (this.levels[depth]?.el === panel) {
                openChildForRow(item, row);
              }
            }, HOVER_OPEN_DELAY);
          } else if (this.levels.length > depth + 1) {
            this.hoverTimer = setTimeout(() => {
              if (this.levels[depth]?.el === panel) {
                this.trimLevels(depth + 1);
              }
            }, HOVER_CLOSE_DELAY);
          }
        });

        row.addEventListener("click", e => {
          activeIdx = idx;
          const pType = (e as PointerEvent).pointerType || "mouse";
          activateItem(item, row, pType);
        });

        listEl.appendChild(row);
      }
      renderedCount = limit;
    };

    const rebuildList = () => {
      this.trimLevels(depth + 1);
      listEl.innerHTML = "";
      rowEntries.length = 0;
      renderedCount = 0;
      if (!filtered.length) {
        const empty = document.createElement("div");
        empty.className = "mm-empty";
        empty.textContent = "No matches";
        listEl.appendChild(empty);
        return;
      }
      const initialCount = Math.max(RENDER_CHUNK_SIZE, activeIdx + 30);
      appendChunk(initialCount);
      const activeEntry = rowEntries[activeIdx];
      if (activeEntry && activeIdx > 6) {
        requestAnimationFrame(() => {
          activeEntry.row.scrollIntoView({ block: "nearest" });
        });
      }
    };

    listEl.addEventListener("scroll", () => {
      if (renderedCount < filtered.length && listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 100) {
        appendChunk(renderedCount + RENDER_CHUNK_SIZE);
      }
    });

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        const q = searchInput!.value.trim().toLowerCase();
        filtered = q
          ? config.items.filter(it => (it.searchKey ?? resolveLabel(it)).toLowerCase().includes(q))
          : config.items;
        activeIdx = q && filtered.length
          ? Math.max(0, filtered.findIndex(it => resolveLabel(it).toLowerCase() === q))
          : Math.max(0, filtered.findIndex(it => resolveRight(it) === "*"));
        rebuildList();
      });
    }

    const level: PanelLevel = {
      el: panel,
      anchorRow,
      refresh: () => {
        for (let i = 0; i < rowEntries.length; i++) {
          updateRowVisual(rowEntries[i], i);
        }
      },
      stepKey: delta => {
        if (!filtered.length) {
          return;
        }
        activeIdx = Phaser.Math.Wrap(activeIdx + delta, 0, filtered.length);
        if (activeIdx >= renderedCount) {
          appendChunk(activeIdx + 30);
        }
        for (let i = 0; i < rowEntries.length; i++) {
          rowEntries[i].row.classList.toggle("active", i === activeIdx);
        }
        rowEntries[activeIdx]?.row.scrollIntoView({ block: "nearest" });
      },
      commitKey: () => {
        const entry = rowEntries[activeIdx];
        if (entry) {
          activateItem(entry.item, entry.row, "mouse");
        }
      },
      expandKey: () => {
        const entry = rowEntries[activeIdx];
        if (entry && hasSubmenu(entry.item)) {
          openChildForRow(entry.item, entry.row);
        }
      },
    };

    root.appendChild(panel);
    this.levels.push(level);
    rebuildList();
    this.positionLevel(depth);

    if (searchInput && (depth === 0 || window.innerWidth >= MOBILE_BREAKPOINT)) {
      searchInput.focus();
    }
  }

  private mountNumberLevel(
    config: Omit<InlineNumberConfig, "pos">,
    depth: number,
    anchorRow: HTMLElement | null,
  ): void {
    const root = this.ensureRoot();
    if (!root) {
      return;
    }
    this.trimLevels(depth);
    anchorRow?.classList.add("expanded");

    const min = config.min ?? 0;
    const max = config.max ?? MAX_SAFE_COUNT;
    const clamp = (n: number) => Phaser.Math.Clamp(Math.round(n), min, max);
    const readInitial = () => clamp(typeof config.value === "function" ? config.value() : config.value);

    const panel = this.createPanelShell(config.title, depth);
    const body = document.createElement("div");
    body.className = "mm-editor";

    const topRow = document.createElement("div");
    topRow.className = "mm-editor-top";

    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = min < 0 ? "text" : "numeric";
    input.className = "mm-input";
    input.value = String(readInitial());
    topRow.appendChild(input);

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "mm-btn mm-btn-primary";
    applyBtn.textContent = "Apply";
    topRow.appendChild(applyBtn);
    body.appendChild(topRow);

    let lastCommitted = readInitial();
    const parseCurrent = () => {
      const raw = input.value.trim();
      return /^-?\d+$/.test(raw) ? clamp(Number(raw)) : lastCommitted;
    };

    const applyValue = (next: number, closeAfter: boolean) => {
      const clamped = clamp(next);
      input.value = String(clamped);
      lastCommitted = clamped;
      globalScene.ui?.playSelect();
      if (closeAfter && depth === 0) {
        this.close(false);
        config.onChange(clamped);
      } else {
        config.onChange(clamped);
        this.refreshAll();
      }
    };

    applyBtn.addEventListener("click", () => {
      applyValue(parseCurrent(), depth === 0);
    });

    input.addEventListener("wheel", e => {
      e.preventDefault();
      const delta = (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1);
      const next = clamp(parseCurrent() + delta);
      input.value = String(next);
      if (config.liveSteps ?? depth > 0) {
        lastCommitted = next;
        config.onChange(next);
        this.refreshAll();
      }
    }, { passive: false });

    const steps: InlineStepChip[] = config.steps ?? [
      { label: "-10", delta: -10 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
    ];

    const chipsWrap = document.createElement("div");
    chipsWrap.className = "mm-chips";
    for (const step of steps) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "mm-chip";
      chip.textContent = step.label;
      chip.addEventListener("click", () => {
        if (step.action) {
          globalScene.ui?.playSelect();
          const res = step.action();
          if (res !== undefined) {
            const clamped = clamp(res);
            input.value = String(clamped);
            lastCommitted = clamped;
            config.onChange(clamped);
          }
          if (this.isOpen()) {
            this.refreshAll();
          }
          return;
        }
        const next = clamp(step.setValue ?? parseCurrent() + (step.delta ?? 0));
        applyValue(next, false);
      });
      chipsWrap.appendChild(chip);
    }
    body.appendChild(chipsWrap);
    panel.appendChild(body);

    const level: PanelLevel = {
      el: panel,
      anchorRow,
      refresh: () => {
        if (typeof config.value === "function" && document.activeElement !== input) {
          const fresh = readInitial();
          input.value = String(fresh);
          lastCommitted = fresh;
        }
      },
      stepKey: dir => {
        const next = clamp(parseCurrent() - dir);
        input.value = String(next);
        if (config.liveSteps ?? depth > 0) {
          lastCommitted = next;
          config.onChange(next);
          this.refreshAll();
        }
      },
      commitKey: () => {
        applyValue(parseCurrent(), depth === 0);
      },
    };

    root.appendChild(panel);
    this.levels.push(level);
    this.positionLevel(depth);
    input.focus();
    input.select();
  }

  private mountTextLevel(
    config: Omit<InlineTextConfig, "pos">,
    depth: number,
    anchorRow: HTMLElement | null,
  ): void {
    const root = this.ensureRoot();
    if (!root) {
      return;
    }
    this.trimLevels(depth);
    anchorRow?.classList.add("expanded");

    const readVal = () => (typeof config.value === "function" ? config.value() : config.value);
    const panel = this.createPanelShell(config.title, depth);
    const body = document.createElement("div");
    body.className = "mm-editor";

    const topRow = document.createElement("div");
    topRow.className = "mm-editor-top";

    const input = document.createElement("input");
    input.type = "text";
    input.className = "mm-input";
    input.maxLength = config.maxLength ?? 18;
    input.value = readVal();
    topRow.appendChild(input);

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "mm-btn mm-btn-primary";
    applyBtn.textContent = "Apply";
    topRow.appendChild(applyBtn);
    body.appendChild(topRow);

    const commitText = () => {
      const val = input.value.trim();
      globalScene.ui?.playSelect();
      if (!val && config.onReset) {
        const next = config.onReset();
        input.value = next;
      } else {
        config.onChange(val);
      }
      if (depth === 0) {
        this.close(false);
      } else {
        this.refreshAll();
      }
    };

    applyBtn.addEventListener("click", commitText);

    if (config.onReset) {
      const chipsWrap = document.createElement("div");
      chipsWrap.className = "mm-chips";
      const clrBtn = document.createElement("button");
      clrBtn.type = "button";
      clrBtn.className = "mm-chip";
      clrBtn.textContent = "Reset Default";
      clrBtn.addEventListener("click", () => {
        globalScene.ui?.playSelect();
        input.value = config.onReset!();
        this.refreshAll();
      });
      chipsWrap.appendChild(clrBtn);
      body.appendChild(chipsWrap);
    }

    panel.appendChild(body);

    const level: PanelLevel = {
      el: panel,
      anchorRow,
      refresh: () => {},
      commitKey: commitText,
    };

    root.appendChild(panel);
    this.levels.push(level);
    this.positionLevel(depth);
    input.focus();
    input.select();
  }

  private mountSubmenuSpec(spec: InlineSubmenuSpec, depth: number, anchorRow: HTMLElement | null): void {
    switch (spec.kind) {
      case "menu":
        this.mountMenuLevel(spec.config, depth, anchorRow);
        break;
      case "number":
        this.mountNumberLevel(spec.config, depth, anchorRow);
        break;
      case "text":
        this.mountTextLevel(spec.config, depth, anchorRow);
        break;
    }
  }

  public openNumber(config: InlineNumberConfig): void {
    if (!this.resetRoot(config.pos)) {
      return;
    }
    this.mountNumberLevel(config, 0, null);
  }

  public openText(config: InlineTextConfig): void {
    if (!this.resetRoot(config.pos)) {
      return;
    }
    this.mountTextLevel(config, 0, null);
  }

  public openItemSearch(
    pos: InlinePoint,
    current: ModifierType,
    options: ModifierType[],
    select: (type: ModifierType) => void,
  ): void {
    const sorted = options
      .slice()
      .sort((a, b) => (b.tier ?? 0) - (a.tier ?? 0) || a.name.localeCompare(b.name));
    this.openMenu({
      pos,
      title: `Item (${current.name})`,
      searchable: true,
      keepOpen: false,
      items: sorted.map(type => ({
        label: type.name,
        rightText: type === current ? "*" : ModifierTier[type.tier] ?? "",
        tone: type === current ? "gold" : tierToTone(type.tier),
        searchKey: `${type.name} ${ModifierTier[type.tier] ?? ""}`,
        onSelect: () => select(type),
      })),
    });
  }

  public openMenu(config: InlineMenuConfig): void {
    if (!config.items.length || !this.resetRoot(config.pos)) {
      return;
    }
    this.mountMenuLevel(config, 0, null);
  }
}

export const inlineMod = new InlineModManager();

export function isInlineModOpen(): boolean {
  return inlineMod.isOpen();
}

export function processInlineModInput(button: Button): boolean {
  return inlineMod.processInput(button);
}

export function closeInlineMod(): void {
  inlineMod.close(false);
}

export function saveModSystemData(): void {
  globalScene.gameData?.saveSystem();
}

export function describeShinyState(shiny: boolean, variant: Variant): string {
  if (!shiny) {
    return "Normal";
  }
  const stars = "*".repeat(variant + 1);
  return `${stars} ${getShinyDescriptor(variant)}`;
}

export function unlockPokemonDexShiny(pokemon: Pokemon): void {
  if (!pokemon.isPlayer() || !globalScene.gameData) {
    return;
  }
  const rootId = pokemon.species.getRootSpeciesId();
  for (const id of [pokemon.species.speciesId, rootId]) {
    const entry = globalScene.gameData.dexData[id];
    if (!entry) {
      continue;
    }
    entry.seenAttr |= pokemon.getDexAttr();
    entry.caughtAttr |= pokemon.getDexAttr();
    if (!entry.caughtCount) {
      entry.caughtCount = 1;
    }
  }
}

export async function refreshPokemonVisuals(pokemon: Pokemon, onUpdated?: () => void): Promise<void> {
  pokemon.luck = pokemon.shiny ? pokemon.variant + 1 : 0;
  if (pokemon.isFusion()) {
    pokemon.fusionLuck = pokemon.fusionShiny ? pokemon.fusionVariant + 1 : 0;
  }
  if (pokemon.isShiny(true) && !(pokemon as unknown as { shinySparkle?: unknown }).shinySparkle) {
    pokemon.initShinySparkle();
  }
  unlockPokemonDexShiny(pokemon);
  await pokemon.loadAssets(false);
  for (const spr of [pokemon.getSprite(), pokemon.getTintSprite()]) {
    if (spr?.renderNodeData?.[globalScene.spriteSubmitter.name]) {
      spr.renderNodeData[globalScene.spriteSubmitter.name]["shiny"] = pokemon.shiny;
      spr.renderNodeData[globalScene.spriteSubmitter.name]["variant"] = pokemon.variant;
    }
  }
  await pokemon.updateRenderNodeData();
  globalScene.updateAndShowText?.(0);
  onUpdated?.();
}

export function setPokemonShinyState(
  pokemon: Pokemon,
  shiny: boolean,
  variant: Variant,
  fusion = false,
  onUpdated?: () => void,
): void {
  if (fusion && pokemon.isFusion()) {
    pokemon.fusionShiny = shiny;
    pokemon.fusionVariant = shiny ? variant : 0;
  } else {
    pokemon.shiny = shiny;
    pokemon.variant = shiny ? variant : 0;
  }
  if (shiny) {
    audioManager.playSound("se/sparkle");
  } else {
    globalScene.ui?.playSelect();
  }
  refreshPokemonVisuals(pokemon, onUpdated);
}

export function cyclePokemonShiny(pokemon: Pokemon, fusion = false, onUpdated?: () => void): void {
  if (fusion && pokemon.isFusion()) {
    if (!pokemon.fusionShiny) {
      setPokemonShinyState(pokemon, true, 0, true, onUpdated);
    } else if (pokemon.fusionVariant < 2) {
      setPokemonShinyState(pokemon, true, (pokemon.fusionVariant + 1) as Variant, true, onUpdated);
    } else {
      setPokemonShinyState(pokemon, false, 0, true, onUpdated);
    }
  } else if (!pokemon.shiny) {
    setPokemonShinyState(pokemon, true, 0, false, onUpdated);
  } else if (pokemon.variant < 2) {
    setPokemonShinyState(pokemon, true, (pokemon.variant + 1) as Variant, false, onUpdated);
  } else {
    setPokemonShinyState(pokemon, false, 0, false, onUpdated);
  }
}

export function setPokemonStatus(pokemon: Pokemon, effect: StatusEffect, onUpdated?: () => void): void {
  if (effect === StatusEffect.NONE) {
    pokemon.resetStatus(true, true, false, false);
  } else if (effect !== StatusEffect.FAINT) {
    pokemon.doSetStatus(effect as ValidStatusEffect);
  }
  pokemon.updateInfo(true);
  onUpdated?.();
}

export function cyclePokemonStatus(pokemon: Pokemon, onUpdated?: () => void): void {
  const cur = pokemon.status?.effect ?? StatusEffect.NONE;
  const idx = STATUS_CYCLE.indexOf(cur);
  const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
  globalScene.ui?.playSelect();
  setPokemonStatus(pokemon, next, onUpdated);
}

export function setPokemonHp(pokemon: Pokemon, nextHp: number, onUpdated?: () => void): void {
  const maxHp = pokemon.getMaxHp();
  const clamped = Phaser.Math.Clamp(Math.round(nextHp), 0, maxHp);
  const wasFainted = pokemon.hp <= 0 || pokemon.status?.effect === StatusEffect.FAINT;
  const fieldKnockout = clamped === 0 && pokemon.hp > 0 && pokemon.isOnField();
  if (fieldKnockout) {
    pokemon.damage(pokemon.hp, true, true);
  } else {
    pokemon.hp = clamped;
  }
  if (clamped > 0 && wasFainted) {
    pokemon.resetStatus(true, false, false, false);
    if (pokemon.isOnField()) {
      pokemon.setVisible(true);
      pokemon.setAlpha(1);
    }
  } else if (clamped === 0 && !fieldKnockout) {
    pokemon.doSetStatus(StatusEffect.FAINT);
  }
  if (pokemon.isEnemy()) {
    const enemy = pokemon as EnemyPokemon;
    if (enemy.bossSegments > 1) {
      enemy.bossSegmentIndex = Math.max(
        0,
        Math.ceil((enemy.hp / Math.max(1, maxHp)) * enemy.bossSegments) - 1,
      );
      (enemy.getBattleInfo() as EnemyBattleInfo)?.updateBossSegmentDividers(enemy);
    }
  }
  pokemon.updateInfo(true);
  onUpdated?.();
  if (fieldKnockout && pokemon.isFainted()) {
    const phases = globalScene.phaseManager;
    const current = phases.getCurrentPhase();
    if (current?.is("CommandPhase")) {
      if (!globalScene.getPlayerField(true).length || !globalScene.getEnemyField(true).length) {
        phases.removeAllPhasesOfType("CommandPhase");
        phases.removeAllPhasesOfType("EnemyCommandPhase");
        phases.removeAllPhasesOfType("TurnStartPhase");
        current.end();
      } else if (current.getPokemon() === pokemon) {
        current.end();
      } else if (pokemon.isPlayer()) {
        phases.tryRemovePhase("CommandPhase", phase => phase.getPokemon() === pokemon);
      }
    }
  }
}

function buildPokemonNameSpec(pokemon: Pokemon, onUpdated?: () => void): Omit<InlineTextConfig, "pos"> {
  const rename = (value: string) => {
    pokemon.nickname = value ? btoa(unescape(encodeURIComponent(value))) : undefined;
    pokemon.updateInfo(true);
    onUpdated?.();
  };
  return {
    title: "Nickname",
    value: () => pokemon.getNameToRender({ useIllusion: false }),
    maxLength: 18,
    onReset: () => {
      rename("");
      return pokemon.getNameToRender({ useIllusion: false });
    },
    onChange: rename,
  };
}

export function openPokemonNameEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openText({ pos, ...buildPokemonNameSpec(pokemon, onUpdated) });
}

function buildPokemonExpSpec(pokemon: Pokemon, onUpdated?: () => void): Omit<InlineNumberConfig, "pos"> {
  const rate = pokemon.species.growthRate;
  const atLevel = (level: number) => getLevelTotalExp(level, rate);
  const floor = atLevel(pokemon.level);
  const next = atLevel(Math.min(MAX_LEVEL, pokemon.level + 1));
  return {
    title: i18next.t("pokemonSummary:expPoints"),
    value: () => pokemon.exp,
    min: atLevel(1),
    max: Math.min(Number.MAX_SAFE_INTEGER, atLevel(MAX_LEVEL)),
    steps: [
      { label: "0%", setValue: floor },
      { label: "50%", setValue: Math.floor((floor + next) / 2) },
      { label: "99%", setValue: Math.max(floor, next - 1) },
      { label: "+1 Lv", setValue: next },
    ],
    onChange: exp => {
      let low = 1;
      let high = MAX_LEVEL;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (atLevel(mid) <= exp) {
          low = mid;
        } else {
          high = mid - 1;
        }
      }
      setPokemonLevel(pokemon, low, onUpdated, exp);
    },
  };
}

export function openPokemonExpEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openNumber({ pos, ...buildPokemonExpSpec(pokemon, onUpdated) });
}

export function setPokemonLevel(pokemon: Pokemon, nextLevel: number, onUpdated?: () => void, exp?: number): void {
  const clamped = Phaser.Math.Clamp(Math.round(nextLevel), 1, MAX_LEVEL);
  const oldMax = Math.max(1, pokemon.getMaxHp());
  const wasAlive = pokemon.hp > 0;
  const ratio = pokemon.hp / oldMax;
  pokemon.level = clamped;
  if (pokemon.isEnemy()) {
    pokemon.getBattleInfo()?.setLevelDisplay(clamped);
  }
  pokemon.exp = exp ?? getLevelTotalExp(clamped, pokemon.species.growthRate);
  pokemon.calculateStats();
  const newMax = pokemon.getMaxHp();
  pokemon.hp = wasAlive ? Phaser.Math.Clamp(Math.round(ratio * newMax), 1, newMax) : 0;
  pokemon.updateInfo(true);
  onUpdated?.();
}

export function setPokemonIv(pokemon: Pokemon, stat: PermanentStat, nextIv: number, onUpdated?: () => void): void {
  const clamped = Phaser.Math.Clamp(Math.round(nextIv), 0, MAX_IV);
  const oldMax = Math.max(1, pokemon.getMaxHp());
  const wasFull = pokemon.hp >= oldMax;
  pokemon.ivs[stat] = clamped;
  pokemon.calculateStats();
  pokemon.hp = wasFull ? pokemon.getMaxHp() : Math.min(pokemon.hp, pokemon.getMaxHp());
  if (pokemon.isPlayer() && globalScene.gameData) {
    const rootId = pokemon.species.getRootSpeciesId();
    const dex = globalScene.gameData.dexData[rootId];
    if (dex) {
      dex.ivs[stat] = Math.max(dex.ivs[stat], clamped);
    }
  }
  pokemon.updateInfo(true);
  onUpdated?.();
}

export function setAllPokemonIvs(pokemon: Pokemon, nextIv: number, onUpdated?: () => void): void {
  const clamped = Phaser.Math.Clamp(Math.round(nextIv), 0, MAX_IV);
  for (const s of PERMANENT_STATS) {
    pokemon.ivs[s] = clamped;
    if (pokemon.isPlayer() && globalScene.gameData) {
      const rootId = pokemon.species.getRootSpeciesId();
      const dex = globalScene.gameData.dexData[rootId];
      if (dex) {
        dex.ivs[s] = Math.max(dex.ivs[s], clamped);
      }
    }
  }
  pokemon.calculateStats();
  if (pokemon.hp > 0) {
    pokemon.hp = Math.min(pokemon.getMaxHp(), Math.max(pokemon.hp, 1));
  }
  pokemon.updateInfo(true);
  onUpdated?.();
}

export function cyclePokemonGender(pokemon: Pokemon, onUpdated?: () => void): void {
  const order = [Gender.MALE, Gender.FEMALE, Gender.GENDERLESS];
  const next = order[(order.indexOf(pokemon.gender) + 1) % order.length];
  pokemon.gender = next;
  globalScene.ui?.playSelect();
  refreshPokemonVisuals(pokemon, onUpdated);
}

let loadingDestination = false;

function canEditBattle(): boolean {
  const { ui, phaseManager } = globalScene;
  const phase = phaseManager.getCurrentPhase();
  if (phase?.is("CommandPhase")) {
    return ui.mode === UiMode.COMMAND || ui.mode === UiMode.FIGHT;
  }
  return (
    phase?.is("SelectModifierPhase")
    && ui.mode === UiMode.MODIFIER_SELECT
    && ui.getHandler<ModifierSelectUiHandler>().canEditBattle
  );
}

async function jumpToBattle(waveIndex: number, biome: BiomeId, onUpdated?: () => void): Promise<void> {
  const { currentBattle, phaseManager, ui } = globalScene;
  const phase = phaseManager.getCurrentPhase();
  if (loadingDestination || !canEditBattle()) {
    ui.playError();
    return;
  }

  loadingDestination = true;
  try {
    await globalScene.loadBiomeAssets(biome);
  } catch {
    ui.playError();
    return;
  } finally {
    loadingDestination = false;
  }

  if (currentBattle !== globalScene.currentBattle || phase !== phaseManager.getCurrentPhase() || !canEditBattle()) {
    return;
  }

  inlineMod.close(false);
  globalScene.disableMenu = true;
  ui.clearText();
  await ui.setMode(UiMode.MESSAGE);
  phaseManager.clearAllPhases();
  phaseManager.pushNew("NewBattlePhase", { waveIndex, biome });
  phase.end();
  onUpdated?.();
}

export async function switchBattleBiome(nextBiome: BiomeId, onUpdated?: () => void): Promise<void> {
  if (globalScene.currentBattle && globalScene.arena && globalScene.arena.biomeId !== nextBiome) {
    await jumpToBattle(globalScene.currentBattle.waveIndex, nextBiome, onUpdated);
  }
}

function buildBiomeItems(onUpdated?: () => void): InlineMenuItem[] {
  const biomeValues = getEnumValues(BiomeId).filter(b => allBiomes.has(b));
  return biomeValues.map(b => ({
    label: getBiomeName(b),
    rightText: () => (globalScene.arena?.biomeId === b ? "*" : ""),
    style: () => (globalScene.arena?.biomeId === b ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
    keepOpen: false,
    onSelect: () => {
      switchBattleBiome(b, onUpdated);
    },
  }));
}

function buildWaveSpec(onUpdated?: () => void): Omit<InlineNumberConfig, "pos"> {
  const { gameMode } = globalScene;
  const max = gameMode.isEndless ? ENDLESS_LAST_WAVE : gameMode.isDaily ? DAILY_LAST_WAVE : CLASSIC_LAST_WAVE;
  return {
    title: "Wave",
    value: () => globalScene.currentBattle?.waveIndex ?? 1,
    min: 1,
    max,
    liveSteps: false,
    steps: [
      { label: "-10", delta: -10 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
    ],
    onChange: waveIndex => {
      const endBiome =
        (gameMode.isClassic && waveIndex > CLASSIC_LAST_WAVE - 10)
        || (gameMode.isDaily && gameMode.isWaveFinal(waveIndex))
        || (gameMode.hasShortBiomes && waveIndex % 50 === 0);
      jumpToBattle(waveIndex, endBiome ? BiomeId.END : globalScene.arena.biomeId, onUpdated);
    },
  };
}

export function openBiomePicker(pos: InlinePoint, onUpdated?: () => void): void {
  if (loadingDestination || !canEditBattle()) {
    globalScene.ui.playError();
    return;
  }
  inlineMod.openMenu({
    pos,
    title: "Biome",
    searchable: true,
    keepOpen: false,
    items: buildBiomeItems(onUpdated),
  });
}

export function openWaveEditor(pos: InlinePoint, onUpdated?: () => void): void {
  if (loadingDestination || !canEditBattle()) {
    globalScene.ui.playError();
    return;
  }
  inlineMod.openNumber({
    pos,
    ...buildWaveSpec(onUpdated),
  });
}

function buildMoneySpec(onUpdated?: () => void): Omit<InlineNumberConfig, "pos"> {
  return {
    title: "Money",
    value: () => globalScene.money ?? 0,
    min: 0,
    max: Number.MAX_SAFE_INTEGER,
    steps: [
      { label: "0", setValue: 0 },
      { label: "+1K", delta: 1000 },
      { label: "+10K", delta: 10000 },
      { label: "+100K", delta: 100000 },
      { label: "MAX", setValue: MAX_SAFE_COUNT },
    ],
    onChange: val => {
      const increased = val >= (globalScene.money ?? 0);
      globalScene.money = val;
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(increased);
      if (globalScene.ui.mode === UiMode.MODIFIER_SELECT) {
        globalScene.ui.getHandler<ModifierSelectUiHandler>().updateCostText();
      }
      onUpdated?.();
    },
  };
}

export function openMoneyEditor(pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openNumber({ pos, ...buildMoneySpec(onUpdated) });
}

export function openBattleQuickMod(pos: InlinePoint, onUpdated?: () => void): void {
  const items: InlineMenuItem[] = [];
  const editable = !loadingDestination && canEditBattle();

  if (editable && globalScene.currentBattle && globalScene.arena) {
    items.push(
      {
        label: "Wave",
        rightText: () => `${globalScene.currentBattle?.waveIndex ?? 1}`,
        submenu: () => ({ kind: "number", config: buildWaveSpec(onUpdated) }),
      },
      {
        label: "Biome",
        rightText: () => getBiomeName(globalScene.arena.biomeId),
        submenu: () => ({
          kind: "menu",
          config: { title: "Biome", searchable: true, keepOpen: false, items: buildBiomeItems(onUpdated) },
        }),
      },
      {
        label: "Weather",
        rightText: () => {
          const wt = globalScene.arena?.weatherType ?? WeatherType.NONE;
          return wt === WeatherType.NONE ? "None" : i18next.t(`arenaFlyout:${toCamelCase(WeatherType[wt])}`);
        },
        children: () =>
          getEnumValues(WeatherType).map(type => ({
            label: type === WeatherType.NONE ? "None" : i18next.t(`arenaFlyout:${toCamelCase(WeatherType[type])}`),
            rightText: () => (type === globalScene.arena?.weatherType ? "*" : ""),
            style: () => (type === globalScene.arena?.weatherType ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
            onSelect: () => {
              if (type !== globalScene.arena.weatherType && !globalScene.arena.trySetWeather(type)) {
                globalScene.ui.playError();
              }
            },
          })),
      },
      {
        label: "Terrain",
        rightText: () => getTerrainName(globalScene.arena?.terrainType ?? TerrainType.NONE) || "None",
        children: () =>
          getEnumValues(TerrainType).map(type => ({
            label: getTerrainName(type) || "None",
            rightText: () => (type === globalScene.arena?.terrainType ? "*" : ""),
            style: () => (type === globalScene.arena?.terrainType ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
            onSelect: () => {
              if (type !== globalScene.arena.terrainType && !globalScene.arena.trySetTerrain(type)) {
                globalScene.ui.playError();
              }
            },
          })),
      },
    );
  }

  items.push(
    {
      label: "Money",
      rightText: () => `${globalScene.money ?? 0}`,
      submenu: () => ({ kind: "number", config: buildMoneySpec(onUpdated) }),
    },
    {
      label: "Party Luck",
      rightText: () => getLuckString(getPartyLuckValue(globalScene.getPlayerParty())),
      submenu: () => ({
        kind: "number",
        config: {
          title: "Party Luck",
          value: () => getPartyLuckValue(globalScene.getPlayerParty()),
          min: 0,
          max: 14,
          steps: [
            { label: "D", setValue: 0 },
            { label: "-1", delta: -1 },
            { label: "+1", delta: 1 },
            { label: "SSS", setValue: 14 },
            {
              label: "RST",
              action: () => {
                setPartyLuckValue(globalScene.getPlayerParty(), undefined);
                globalScene.updateAndShowText(0);
                return undefined;
              },
            },
          ],
          onChange: val => {
            setPartyLuckValue(globalScene.getPlayerParty(), val);
            globalScene.updateAndShowText(0);
            onUpdated?.();
          },
        },
      }),
    },
    {
      label: "Score",
      rightText: () => `${globalScene.score ?? 0}`,
      submenu: () => ({
        kind: "number",
        config: {
          title: "Score",
          value: () => globalScene.score ?? 0,
          min: 0,
          max: Number.MAX_SAFE_INTEGER,
          steps: [
            { label: "0", setValue: 0 },
            { label: "+1K", delta: 1000 },
            { label: "+10K", delta: 10000 },
            { label: "+100K", delta: 100000 },
          ],
          onChange: val => {
            globalScene.score = val;
            globalScene.updateScoreText();
            onUpdated?.();
          },
        },
      }),
    },
  );

  inlineMod.openMenu({
    pos,
    title: "Battle & Run",
    searchable: false,
    keepOpen: true,
    items,
  });
}

function buildPokemonHpSpec(pokemon: Pokemon, onUpdated?: () => void): Omit<InlineNumberConfig, "pos"> {
  const maxHp = pokemon.getMaxHp();
  return {
    title: "HP",
    value: () => pokemon.hp,
    min: 0,
    max: maxHp,
    steps: [
      { label: "0", setValue: 0 },
      { label: "1", setValue: 1 },
      { label: "-25%", delta: -Math.max(1, Math.round(maxHp * 0.25)) },
      { label: "50%", setValue: Math.max(1, Math.round(maxHp * 0.5)) },
      { label: "FULL", setValue: maxHp },
    ],
    onChange: val => setPokemonHp(pokemon, val, onUpdated),
  };
}

export function openPokemonHpEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openNumber({ pos, ...buildPokemonHpSpec(pokemon, onUpdated) });
}

function buildPokemonLevelSpec(pokemon: Pokemon, onUpdated?: () => void): Omit<InlineNumberConfig, "pos"> {
  return {
    title: "Level",
    value: () => pokemon.level,
    min: 1,
    max: MAX_LEVEL,
    steps: [
      { label: "-10", delta: -10 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
      { label: "MAX", setValue: Math.max(100, globalScene.getMaxExpLevel?.() || 100) },
    ],
    onChange: val => setPokemonLevel(pokemon, val, onUpdated),
  };
}

export function openPokemonLevelEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openNumber({ pos, ...buildPokemonLevelSpec(pokemon, onUpdated) });
}

function buildPokemonIvSpec(
  pokemon: Pokemon,
  stat: PermanentStat,
  onUpdated?: () => void,
): Omit<InlineNumberConfig, "pos"> {
  return {
    title: `${i18next.t(getStatKey(stat))} IV`,
    value: () => pokemon.ivs[stat],
    min: 0,
    max: MAX_IV,
    steps: [
      { label: "0", setValue: 0 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "31", setValue: MAX_IV },
      {
        label: "ALL 31",
        action: () => {
          setAllPokemonIvs(pokemon, MAX_IV, onUpdated);
          return MAX_IV;
        },
      },
    ],
    onChange: val => setPokemonIv(pokemon, stat, val, onUpdated),
  };
}

export function openPokemonIvEditor(
  pokemon: Pokemon,
  stat: PermanentStat,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openNumber({ pos, ...buildPokemonIvSpec(pokemon, stat, onUpdated) });
}

function buildPokemonIvsItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  return [
    {
      label: "Max All IVs",
      rightText: "31",
      style: TextStyle.SUMMARY_GOLD,
      onSelect: () => setAllPokemonIvs(pokemon, MAX_IV, onUpdated),
    },
    {
      label: "Zero All IVs",
      rightText: "0",
      onSelect: () => setAllPokemonIvs(pokemon, 0, onUpdated),
    },
    ...PERMANENT_STATS.map(stat => ({
      label: i18next.t(getStatKey(stat)),
      rightText: () => `${pokemon.ivs[stat]}/31`,
      style: () => (pokemon.ivs[stat] === MAX_IV ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      submenu: () => ({ kind: "number" as const, config: buildPokemonIvSpec(pokemon, stat, onUpdated) }),
    })),
  ];
}

export function openPokemonIvsMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "IVs",
    searchable: false,
    keepOpen: true,
    items: buildPokemonIvsItems(pokemon, onUpdated),
  });
}

function buildMovePickerItems(
  pokemon: Pokemon,
  slotIndex: number,
  onUpdated?: () => void,
): InlineMenuItem[] {
  const getMoveset = () => (globalScene.ui.mode === UiMode.FIGHT ? pokemon.getMoveset() : pokemon.moveset);
  const validMoves = allMoves.filter(m => m && m.id !== MoveId.NONE && m.name && !m.name.endsWith(" (N)"));
  const items: InlineMenuItem[] = [];
  if (slotIndex < getMoveset().length && getMoveset().length > 1) {
    items.push({
      label: "(Empty Slot)",
      style: TextStyle.SUMMARY_PINK,
      onSelect: () => {
        const ms = getMoveset();
        if (slotIndex < ms.length && ms.length > 1) {
          ms.splice(slotIndex, 1);
          onUpdated?.();
        }
      },
    });
  }
  for (const move of validMoves) {
    items.push({
      label: move.name,
      rightText: () => (getMoveset()[slotIndex]?.moveId === move.id ? "*" : `${move.pp}PP`),
      searchKey: `${move.name} ${PokemonType[move.type] ?? ""}`,
      style: () => (getMoveset()[slotIndex]?.moveId === move.id ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => {
        const ms = getMoveset();
        if (ms[slotIndex]?.moveId === move.id) {
          return;
        }
        const prevPpUp = ms[slotIndex]?.ppUp ?? 0;
        const pm = new PokemonMove(move.id, 0, prevPpUp);
        if (slotIndex < ms.length) {
          ms[slotIndex] = pm;
        } else {
          ms.push(pm);
        }
        pokemon.loadAssets(false);
        onUpdated?.();
      },
    });
  }
  return items;
}

export function openMovePicker(
  pokemon: Pokemon,
  slotIndex: number,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: `Slot ${slotIndex + 1} Move`,
    searchable: true,
    keepOpen: false,
    items: buildMovePickerItems(pokemon, slotIndex, onUpdated),
  });
}

function buildMovePpSpec(
  pokemon: Pokemon,
  slotIndex: number,
  onUpdated?: () => void,
): Omit<InlineNumberConfig, "pos"> | null {
  const moveset = globalScene.ui.mode === UiMode.FIGHT ? pokemon.getMoveset() : pokemon.moveset;
  const move = moveset[slotIndex];
  if (!move) {
    return null;
  }
  return {
    title: `${move.getName()} PP`,
    value: () => move.getMovePp() - move.ppUsed,
    min: 0,
    max: 999,
    steps: [
      { label: "0", setValue: 0 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      {
        label: "FULL",
        action: () => {
          move.ppUsed = 0;
          onUpdated?.();
          return move.getMovePp();
        },
      },
      {
        label: "PP+3",
        action: () => {
          move.maxPpOverride = undefined;
          move.ppUp = MAX_PP_UP;
          move.ppUsed = 0;
          onUpdated?.();
          return move.getMovePp();
        },
      },
    ],
    onChange: val => {
      const naturalMax = move.getMove().pp + move.ppUp * Math.floor(move.getMove().pp / 5);
      if (val > naturalMax) {
        move.maxPpOverride = val;
        move.ppUsed = 0;
      } else {
        move.maxPpOverride = undefined;
        const maxPp = move.getMovePp();
        move.ppUsed = Phaser.Math.Clamp(maxPp - val, 0, maxPp);
      }
      onUpdated?.();
    },
  };
}

export function openMovePpEditor(
  pokemon: Pokemon,
  slotIndex: number,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const spec = buildMovePpSpec(pokemon, slotIndex, onUpdated);
  if (spec) {
    inlineMod.openNumber({ pos, ...spec });
  }
}

function buildPokemonMovesItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  const items: InlineMenuItem[] = [
    {
      label: "Restore All PP",
      style: TextStyle.SUMMARY_GREEN,
      onSelect: () => {
        for (const m of pokemon.moveset) {
          m.ppUsed = 0;
        }
        onUpdated?.();
      },
    },
    {
      label: "Max PP Ups (+3)",
      style: TextStyle.SUMMARY_GOLD,
      onSelect: () => {
        for (const m of pokemon.moveset) {
          m.ppUp = MAX_PP_UP;
          m.ppUsed = 0;
        }
        onUpdated?.();
      },
    },
  ];

  for (let i = 0; i < 4; i++) {
    items.push({
      label: () => {
        const m = pokemon.moveset[i];
        return m ? `${i + 1}. ${m.getName()}` : `${i + 1}. (Add Move)`;
      },
      rightText: () => {
        const m = pokemon.moveset[i];
        return m ? `${m.getMovePp() - m.ppUsed}/${m.getMovePp()}` : "+";
      },
      submenu: () => {
        const m = pokemon.moveset[i];
        if (!m) {
          return {
            kind: "menu",
            config: {
              title: `Slot ${i + 1} Move`,
              searchable: true,
              keepOpen: true,
              items: buildMovePickerItems(pokemon, i, onUpdated),
            },
          };
        }
        const slotItems: InlineMenuItem[] = [
          {
            label: "Change Move",
            rightText: () => pokemon.moveset[i]?.getName() ?? "",
            submenu: () => ({
              kind: "menu",
              config: {
                title: `Slot ${i + 1} Move`,
                searchable: true,
                keepOpen: true,
                items: buildMovePickerItems(pokemon, i, onUpdated),
              },
            }),
          },
          {
            label: "Edit PP / Max PP",
            rightText: () => {
              const cur = pokemon.moveset[i];
              return cur ? `${cur.getMovePp() - cur.ppUsed}/${cur.getMovePp()}` : "";
            },
            submenu: () => {
              const spec = buildMovePpSpec(pokemon, i, onUpdated);
              return spec ? { kind: "number", config: spec } : null;
            },
          },
          {
            label: "PP Ups",
            rightText: () => `+${pokemon.moveset[i]?.ppUp ?? 0}`,
            children: [0, 1, 2, 3].map(ups => ({
              label: `+${ups} PP Ups`,
              rightText: () => ((pokemon.moveset[i]?.ppUp ?? 0) === ups ? "*" : ""),
              style: () => ((pokemon.moveset[i]?.ppUp ?? 0) === ups ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
              onSelect: () => {
                const cur = pokemon.moveset[i];
                if (!cur) {
                  return;
                }
                cur.maxPpOverride = undefined;
                cur.ppUp = ups;
                cur.ppUsed = Math.min(cur.ppUsed, cur.getMovePp());
                onUpdated?.();
              },
            })),
          },
        ];
        if (pokemon.moveset.length > 1) {
          slotItems.push({
            label: "Remove Move",
            style: TextStyle.SUMMARY_PINK,
            onSelect: () => {
              if (pokemon.moveset.length > 1 && pokemon.moveset[i]) {
                pokemon.moveset.splice(i, 1);
                onUpdated?.();
              }
            },
          });
        }
        return {
          kind: "menu",
          config: {
            title: m.getName(),
            searchable: false,
            keepOpen: true,
            items: slotItems,
          },
        };
      },
    });
  }

  return items;
}

export function openPokemonMovesMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "Moves & PP",
    searchable: false,
    keepOpen: true,
    items: buildPokemonMovesItems(pokemon, onUpdated),
  });
}

function buildPokemonStageSpec(
  pokemon: Pokemon,
  stat: BattleStat,
  onUpdated?: () => void,
): Omit<InlineNumberConfig, "pos"> {
  return {
    title: i18next.t(getStatKey(stat)),
    value: () => pokemon.getStatStage(stat),
    min: MIN_STAGE,
    max: MAX_STAGE,
    steps: [
      { label: "-6", setValue: MIN_STAGE },
      { label: "-1", delta: -1 },
      { label: "0", setValue: 0 },
      { label: "+1", delta: 1 },
      { label: "+6", setValue: MAX_STAGE },
    ],
    onChange: val => {
      pokemon.setStatStage(stat, val);
      pokemon.updateInfo(true);
      onUpdated?.();
    },
  };
}

export function openPokemonStageEditor(
  pokemon: Pokemon,
  stat: BattleStat,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openNumber({ pos, ...buildPokemonStageSpec(pokemon, stat, onUpdated) });
}

function buildPokemonStagesItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  return [
    {
      label: "Max All (+6)",
      style: TextStyle.SUMMARY_GOLD,
      onSelect: () => {
        for (const s of BATTLE_STATS) {
          pokemon.setStatStage(s, MAX_STAGE);
        }
        pokemon.updateInfo(true);
        onUpdated?.();
      },
    },
    {
      label: "Reset All (0)",
      onSelect: () => {
        for (const s of BATTLE_STATS) {
          pokemon.setStatStage(s, 0);
        }
        pokemon.updateInfo(true);
        onUpdated?.();
      },
    },
    ...BATTLE_STATS.map(stat => ({
      label: i18next.t(getStatKey(stat)),
      rightText: () => {
        const st = pokemon.getStatStage(stat);
        return st > 0 ? `+${st}` : `${st}`;
      },
      style: () => {
        const st = pokemon.getStatStage(stat);
        return st > 0 ? TextStyle.SUMMARY_GOLD : st < 0 ? TextStyle.SUMMARY_PINK : TextStyle.WINDOW;
      },
      submenu: () => ({ kind: "number" as const, config: buildPokemonStageSpec(pokemon, stat, onUpdated) }),
    })),
  ];
}

export function openPokemonStagesMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "Stat Stages",
    searchable: false,
    keepOpen: true,
    items: buildPokemonStagesItems(pokemon, onUpdated),
  });
}

function buildNatureItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  return getEnumValues(Nature).map(n => ({
    label: getNatureName(n, true, true, true),
    rightText: () => (pokemon.getNature() === n ? "*" : ""),
    style: () => (pokemon.getNature() === n ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
    onSelect: () => {
      pokemon.customPokemonData.nature = -1;
      pokemon.setNature(n);
      if (pokemon.isPlayer() && globalScene.gameData) {
        const rootId = pokemon.species.getRootSpeciesId();
        const dex = globalScene.gameData.dexData[rootId];
        if (dex) {
          dex.natureAttr |= 1 << (n + 1);
        }
      }
      pokemon.updateInfo(true);
      onUpdated?.();
    },
  }));
}

export function openPokemonNaturePicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "Nature",
    searchable: true,
    keepOpen: false,
    items: buildNatureItems(pokemon, onUpdated),
  });
}

function buildAbilityItems(pokemon: Pokemon, passive: boolean, onUpdated?: () => void): InlineMenuItem[] {
  const validAbilities = allAbilities.filter(a => a && a.id !== AbilityId.NONE && a.name && !a.name.endsWith(" (N)"));
  const items: InlineMenuItem[] = [];

  if (passive) {
    items.push({
      label: () => `Passive: ${pokemon.passive ? "Enabled" : "Disabled"}`,
      style: () => (pokemon.passive ? TextStyle.SUMMARY_GREEN : TextStyle.SUMMARY_PINK),
      onSelect: () => {
        pokemon.passive = !pokemon.passive;
        if (pokemon.isPlayer() && globalScene.gameData) {
          const rootId = pokemon.species.getRootSpeciesId();
          const sd = globalScene.gameData.starterData[rootId];
          if (sd) {
            sd.passiveAttr = pokemon.passive ? Passive.UNLOCKED | Passive.ENABLED : 0;
          }
        }
        onUpdated?.();
      },
    });
    items.push({
      label: "Species Default Passive",
      style: TextStyle.SUMMARY_BLUE,
      onSelect: () => {
        pokemon.passive = true;
        pokemon.customPokemonData.passive = -1;
        if (pokemon.summonData) {
          pokemon.summonData.passiveAbility = AbilityId.NONE;
        }
        onUpdated?.();
      },
    });
  } else {
    const speciesForm = pokemon.getSpeciesForm(true);
    const count = speciesForm.getAbilityCount();
    for (let idx = 0; idx < count; idx++) {
      const abId = speciesForm.getAbility(idx);
      const ab = allAbilities[abId];
      if (!ab) {
        continue;
      }
      items.push({
        label: `[Species] ${ab.name}`,
        style: TextStyle.SUMMARY_BLUE,
        onSelect: () => {
          pokemon.abilityIndex = idx;
          pokemon.customPokemonData.ability = -1;
          if (pokemon.fusionCustomPokemonData) {
            pokemon.fusionCustomPokemonData.ability = -1;
          }
          if (pokemon.summonData) {
            pokemon.summonData.ability = AbilityId.NONE;
          }
          onUpdated?.();
        },
      });
    }
  }

  for (const ab of validAbilities) {
    items.push({
      label: ab.name,
      rightText: () => {
        const cur = passive ? pokemon.getPassiveAbility().id : pokemon.getAbility(true).id;
        return cur === ab.id ? "*" : "";
      },
      style: () => {
        const cur = passive ? pokemon.getPassiveAbility().id : pokemon.getAbility(true).id;
        return cur === ab.id ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW;
      },
      onSelect: () => {
        if (passive) {
          pokemon.passive = true;
          pokemon.customPokemonData.passive = ab.id;
          if (pokemon.summonData?.passiveAbility) {
            pokemon.summonData.passiveAbility = ab.id;
          }
        } else {
          pokemon.customPokemonData.ability = ab.id;
          if (pokemon.fusionCustomPokemonData) {
            pokemon.fusionCustomPokemonData.ability = ab.id;
          }
          if (pokemon.summonData?.ability) {
            pokemon.summonData.ability = ab.id;
          }
        }
        onUpdated?.();
      },
    });
  }

  return items;
}

export function openPokemonAbilityPicker(
  pokemon: Pokemon,
  passive: boolean,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: passive ? "Passive Ability" : "Ability",
    searchable: true,
    keepOpen: passive,
    items: buildAbilityItems(pokemon, passive, onUpdated),
  });
}

function buildTeraItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  const unlockTera = () => {
    if (globalScene.gameData && !Object.hasOwn(globalScene.gameData.achvUnlocks, achvs.TERASTALLIZE.id)) {
      globalScene.gameData.achvUnlocks[achvs.TERASTALLIZE.id] = Date.now();
    }
  };
  return [
    {
      label: () => `Terastallized: ${pokemon.isTerastallized ? "ON" : "OFF"}`,
      style: () => (pokemon.isTerastallized ? TextStyle.SUMMARY_GOLD : TextStyle.SUMMARY_BLUE),
      onSelect: () => {
        unlockTera();
        pokemon.isTerastallized = !pokemon.isTerastallized;
        pokemon.updateRenderNodeData();
        onUpdated?.();
      },
    },
    ...TERA_TYPES.map(t => {
      const typeName = toTitleCase(i18next.t(getPokemonTypeLocaleKey(t)));
      return {
        label: typeName,
        rightText: () => (pokemon.getTeraType() === t ? "*" : ""),
        style: () => (pokemon.getTeraType() === t ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
        searchKey: `${typeName} ${PokemonType[t]}`,
        onSelect: () => {
          unlockTera();
          pokemon.teraType = t;
          pokemon.updateRenderNodeData();
          onUpdated?.();
        },
      };
    }),
  ];
}

export function openPokemonTeraMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "Tera",
    searchable: true,
    keepOpen: true,
    items: buildTeraItems(pokemon, onUpdated),
  });
}

function buildPokeballItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  return getEnumValues(PokeballType).map(pb => ({
    label: getPokeballName(pb),
    rightText: () => (pokemon.pokeball === pb ? "*" : ""),
    style: () => (pokemon.pokeball === pb ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
    onSelect: () => {
      pokemon.pokeball = pb;
      onUpdated?.();
    },
  }));
}

export function openPokemonPokeballPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "Pokeball",
    searchable: false,
    keepOpen: false,
    items: buildPokeballItems(pokemon, onUpdated),
  });
}

function buildSpeciesItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  const allSpecies = speciesDataRegistry.getAllSpecies();
  return allSpecies.map(sp => ({
    label: `#${sp.speciesId} ${sp.name}`,
    rightText: () => (pokemon.species.speciesId === sp.speciesId ? "*" : ""),
    style: () => (pokemon.species.speciesId === sp.speciesId ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
    searchKey: `${sp.speciesId} ${sp.name}`,
    onSelect: async () => {
      if (pokemon.species.speciesId === sp.speciesId) {
        return;
      }
      pokemon.species = sp;
      pokemon.formIndex = 0;
      pokemon.abilityIndex = Math.min(pokemon.abilityIndex, Math.max(0, sp.getAbilityCount() - 1));
      pokemon.generateName();
      pokemon.exp = getLevelTotalExp(pokemon.level, sp.growthRate);
      pokemon.calculateStats();
      pokemon.hp = Math.min(pokemon.getMaxHp(), pokemon.hp);
      pokemon.setScale(pokemon.getSpriteScale());
      await refreshPokemonVisuals(pokemon, onUpdated);
      globalScene.updateFieldScale?.();
    },
  }));
}

export function openPokemonSpeciesPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "Species",
    searchable: true,
    keepOpen: false,
    items: buildSpeciesItems(pokemon, onUpdated),
  });
}

function buildFormItems(pokemon: Pokemon, onUpdated?: () => void): InlineMenuItem[] {
  const forms = pokemon.species.forms;
  if (!forms || forms.length <= 1) {
    return [];
  }
  return forms.map((f, idx) => {
    const formLabel = pokemon.species.getFormNameToDisplay(idx) || f.formName || f.formKey || `Form ${idx + 1}`;
    return {
      label: formLabel,
      rightText: () => (pokemon.formIndex === idx ? "*" : ""),
      style: () => (pokemon.formIndex === idx ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: async () => {
        pokemon.formIndex = idx;
        pokemon.abilityIndex = Math.min(
          pokemon.abilityIndex,
          Math.max(0, pokemon.getSpeciesForm(true).getAbilityCount() - 1),
        );
        pokemon.generateName();
        pokemon.calculateStats();
        pokemon.hp = Math.min(pokemon.getMaxHp(), pokemon.hp);
        pokemon.setScale(pokemon.getSpriteScale());
        await refreshPokemonVisuals(pokemon, onUpdated);
        globalScene.updateFieldScale?.();
      },
    };
  });
}

export function openPokemonFormPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const items = buildFormItems(pokemon, onUpdated);
  if (!items.length) {
    return;
  }
  inlineMod.openMenu({
    pos,
    title: "Form",
    searchable: items.length > AUTO_SEARCH_THRESHOLD,
    keepOpen: false,
    items,
  });
}

function buildSpeciesCandySpec(starterId: StarterSpeciesId, onUpdated?: () => void): Omit<InlineNumberConfig, "pos"> | null {
  const sd = globalScene.gameData?.starterData[starterId];
  if (!sd) {
    return null;
  }
  return {
    title: "Candies",
    value: () => sd.candyCount,
    min: 0,
    max: MAX_SAFE_COUNT,
    steps: [
      { label: "0", setValue: 0 },
      { label: "-10", delta: -10 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
      { label: "+100", delta: 100 },
    ],
    onChange: val => {
      sd.candyCount = val;
      saveModSystemData();
      onUpdated?.();
    },
  };
}

export function openPokemonQuickMod(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  const items: InlineMenuItem[] = [
    {
      label: "HP",
      rightText: () => `${pokemon.hp}/${pokemon.getMaxHp()}`,
      submenu: () => ({ kind: "number", config: buildPokemonHpSpec(pokemon, onUpdated) }),
    },
    {
      label: "Level",
      rightText: () => `${pokemon.level}`,
      submenu: () => ({ kind: "number", config: buildPokemonLevelSpec(pokemon, onUpdated) }),
    },
    {
      label: "Shiny",
      rightText: () => describeShinyState(pokemon.shiny, pokemon.variant),
      style: () => (pokemon.shiny ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => cyclePokemonShiny(pokemon, false, onUpdated),
      children: () =>
        SHINY_OPTIONS.map(opt => ({
          label: opt.label,
          rightText: () => (pokemon.shiny === opt.shiny && (!opt.shiny || pokemon.variant === opt.variant) ? "*" : ""),
          style: () =>
            pokemon.shiny === opt.shiny && (!opt.shiny || pokemon.variant === opt.variant)
              ? TextStyle.SUMMARY_GOLD
              : TextStyle.WINDOW,
          onSelect: () => setPokemonShinyState(pokemon, opt.shiny, opt.variant, false, onUpdated),
        })),
    },
  ];

  if (pokemon.isFusion()) {
    items.push({
      label: "Fusion Shiny",
      rightText: () => describeShinyState(pokemon.fusionShiny, pokemon.fusionVariant),
      style: () => (pokemon.fusionShiny ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => cyclePokemonShiny(pokemon, true, onUpdated),
      children: () =>
        SHINY_OPTIONS.map(opt => ({
          label: opt.label,
          rightText: () =>
            pokemon.fusionShiny === opt.shiny && (!opt.shiny || pokemon.fusionVariant === opt.variant) ? "*" : "",
          style: () =>
            pokemon.fusionShiny === opt.shiny && (!opt.shiny || pokemon.fusionVariant === opt.variant)
              ? TextStyle.SUMMARY_GOLD
              : TextStyle.WINDOW,
          onSelect: () => setPokemonShinyState(pokemon, opt.shiny, opt.variant, true, onUpdated),
        })),
    });
  }

  items.push(
    {
      label: "Moves & PP",
      rightText: () => `${pokemon.moveset.length}/4`,
      children: () => buildPokemonMovesItems(pokemon, onUpdated),
    },
    {
      label: "IVs",
      rightText: () => `${pokemon.ivs.reduce((a, b) => a + b, 0)}/186`,
      children: () => buildPokemonIvsItems(pokemon, onUpdated),
    },
    {
      label: "Stat Stages",
      rightText: () => {
        const active = BATTLE_STATS.filter(s => pokemon.getStatStage(s) !== 0).length;
        return active ? `${active} set` : "0";
      },
      children: () => buildPokemonStagesItems(pokemon, onUpdated),
    },
    {
      label: "Ability",
      rightText: () => pokemon.getAbility(true).name,
      submenu: () => ({
        kind: "menu",
        config: {
          title: "Ability",
          searchable: true,
          keepOpen: true,
          items: buildAbilityItems(pokemon, false, onUpdated),
        },
      }),
    },
    {
      label: "Passive",
      rightText: () => (pokemon.hasPassive() ? pokemon.getPassiveAbility().name : "OFF"),
      submenu: () => ({
        kind: "menu",
        config: {
          title: "Passive Ability",
          searchable: true,
          keepOpen: true,
          items: buildAbilityItems(pokemon, true, onUpdated),
        },
      }),
    },
    {
      label: "Nature",
      rightText: () => getNatureName(pokemon.getNature(), false, true, true),
      submenu: () => ({
        kind: "menu",
        config: {
          title: "Nature",
          searchable: true,
          keepOpen: true,
          items: buildNatureItems(pokemon, onUpdated),
        },
      }),
    },
    {
      label: "Tera",
      rightText: () =>
        `${toTitleCase(i18next.t(getPokemonTypeLocaleKey(pokemon.getTeraType())))}${pokemon.isTerastallized ? "*" : ""}`,
      submenu: () => ({
        kind: "menu",
        config: {
          title: "Tera",
          searchable: true,
          keepOpen: true,
          items: buildTeraItems(pokemon, onUpdated),
        },
      }),
    },
    {
      label: "Status",
      rightText: () => (pokemon.status ? StatusEffect[pokemon.status.effect] : "NONE"),
      onSelect: () => cyclePokemonStatus(pokemon, onUpdated),
      children: () =>
        STATUS_CYCLE.map(eff => ({
          label: StatusEffect[eff],
          rightText: () => ((pokemon.status?.effect ?? StatusEffect.NONE) === eff ? "*" : ""),
          style: () => ((pokemon.status?.effect ?? StatusEffect.NONE) === eff ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
          onSelect: () => setPokemonStatus(pokemon, eff, onUpdated),
        })),
    },
    {
      label: "Species",
      rightText: () => pokemon.species.name,
      submenu: () => ({
        kind: "menu",
        config: {
          title: "Species",
          searchable: true,
          keepOpen: true,
          items: buildSpeciesItems(pokemon, onUpdated),
        },
      }),
    },
    {
      label: "Form",
      rightText: () => {
        const forms = pokemon.species.forms;
        if (!forms || forms.length <= 1) {
          return "None";
        }
        const f = forms[pokemon.formIndex];
        return pokemon.species.getFormNameToDisplay(pokemon.formIndex) || f?.formName || f?.formKey || `#${pokemon.formIndex + 1}`;
      },
      submenu: () => {
        const formItems = buildFormItems(pokemon, onUpdated);
        if (!formItems.length) {
          return null;
        }
        return {
          kind: "menu",
          config: {
            title: "Form",
            searchable: formItems.length > AUTO_SEARCH_THRESHOLD,
            keepOpen: true,
            items: formItems,
          },
        };
      },
    },
    {
      label: "Gender",
      rightText: () => Gender[pokemon.gender] ?? "NONE",
      onSelect: () => cyclePokemonGender(pokemon, onUpdated),
      children: () =>
        [Gender.MALE, Gender.FEMALE, Gender.GENDERLESS].map(g => ({
          label: toTitleCase(Gender[g] ?? "None"),
          rightText: () => (pokemon.gender === g ? "*" : ""),
          style: () => (pokemon.gender === g ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
          onSelect: () => {
            pokemon.gender = g;
            refreshPokemonVisuals(pokemon, onUpdated);
          },
        })),
    },
    {
      label: "Pokeball",
      rightText: () => getPokeballName(pokemon.pokeball),
      children: () => buildPokeballItems(pokemon, onUpdated),
    },
    {
      label: "Nickname",
      rightText: () => pokemon.getNameToRender({ useIllusion: false }),
      submenu: () => ({ kind: "text", config: buildPokemonNameSpec(pokemon, onUpdated) }),
    },
    {
      label: "EXP",
      rightText: () => `${pokemon.exp}`,
      submenu: () => ({ kind: "number", config: buildPokemonExpSpec(pokemon, onUpdated) }),
    },
    {
      label: "Friendship",
      rightText: () => `${pokemon.friendship ?? 0}`,
      submenu: () => ({
        kind: "number",
        config: {
          title: "Friendship",
          value: () => pokemon.friendship ?? 0,
          min: 0,
          max: MAX_FRIENDSHIP,
          steps: [
            { label: "0", setValue: 0 },
            { label: "-25", delta: -25 },
            { label: "+25", delta: 25 },
            { label: "MAX", setValue: MAX_FRIENDSHIP },
          ],
          onChange: val => {
            pokemon.friendship = val;
            onUpdated?.();
          },
        },
      }),
    },
    {
      label: "Pokerus",
      rightText: () => (pokemon.pokerus ? "ON" : "OFF"),
      style: () => (pokemon.pokerus ? TextStyle.SUMMARY_PINK : TextStyle.WINDOW),
      onSelect: () => {
        pokemon.pokerus = !pokemon.pokerus;
        onUpdated?.();
      },
    },
  );

  if (pokemon.isPlayer() && globalScene.gameData) {
    items.push({
      label: "Candies",
      rightText: () => `x${globalScene.gameData.starterData[pokemon.species.getRootSpeciesId()]?.candyCount ?? 0}`,
      submenu: () => {
        const spec = buildSpeciesCandySpec(pokemon.species.getRootSpeciesId(), onUpdated);
        return spec ? { kind: "number", config: spec } : null;
      },
    });
  }

  if (pokemon.isEnemy()) {
    const enemy = pokemon as EnemyPokemon;
    items.push({
      label: "Boss Bars",
      rightText: () => `${enemy.bossSegments || 0}`,
      submenu: () => ({
        kind: "number",
        config: {
          title: "Boss Bars",
          value: () => enemy.bossSegments || 0,
          min: 0,
          max: 10,
          steps: [
            { label: "OFF", setValue: 0 },
            { label: "2", setValue: 2 },
            { label: "3", setValue: 3 },
            { label: "5", setValue: 5 },
          ],
          onChange: val => {
            enemy.setBoss(val >= 2, val >= 2 ? val : 0);
            enemy.calculateStats();
            enemy.hp = enemy.getMaxHp();
            (enemy.getBattleInfo() as EnemyBattleInfo)?.updateBossSegments(enemy);
            enemy.updateInfo(true);
            onUpdated?.();
          },
        },
      }),
    });
  }

  inlineMod.openMenu({
    pos,
    title: pokemon.getNameToRender({ prependFormName: false }),
    searchable: false,
    keepOpen: true,
    items,
  });
}

export function openSpeciesCandyEditor(
  starterId: StarterSpeciesId,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const spec = buildSpeciesCandySpec(starterId, onUpdated);
  if (spec) {
    inlineMod.openNumber({ pos, ...spec });
  }
}

export function toggleStarterEggMove(
  starterId: StarterSpeciesId,
  eggMoveIndex: number,
  onUpdated?: () => void,
): boolean {
  const sd = globalScene.gameData?.starterData[starterId];
  if (!sd) {
    return false;
  }
  const bit = 1 << eggMoveIndex;
  const nowUnlocked = (sd.eggMoves & bit) === 0;
  if (nowUnlocked) {
    sd.eggMoves |= bit;
    audioManager.playSound("se/buy");
  } else {
    sd.eggMoves &= ~bit;
    globalScene.ui?.playSelect();
  }
  saveModSystemData();
  onUpdated?.();
  return nowUnlocked;
}

export function toggleAllStarterEggMoves(starterId: StarterSpeciesId, onUpdated?: () => void): void {
  const sd = globalScene.gameData?.starterData[starterId];
  if (!sd) {
    return;
  }
  const allMask = 0b1111;
  if ((sd.eggMoves & allMask) === allMask) {
    sd.eggMoves = 0;
    globalScene.ui?.playSelect();
  } else {
    sd.eggMoves = allMask;
    audioManager.playSound("se/buy");
  }
  saveModSystemData();
  onUpdated?.();
}

export function unlockStarterSpecies(starterId: StarterSpeciesId, fullUnlock = false, onUpdated?: () => void): void {
  if (!globalScene.gameData) {
    return;
  }
  const species = speciesDataRegistry.getSpecies(starterId);
  const dex = globalScene.gameData.dexData[starterId];
  const sd = globalScene.gameData.starterData[starterId];
  if (!dex || !sd) {
    return;
  }
  if (fullUnlock) {
    dex.seenAttr = species.getFullUnlocksData();
    dex.caughtAttr = species.getFullUnlocksData();
    dex.natureAttr = 0x3fffffe;
    dex.ivs = [MAX_IV, MAX_IV, MAX_IV, MAX_IV, MAX_IV, MAX_IV];
    sd.abilityAttr = AbilityAttr.ABILITY_1 | AbilityAttr.ABILITY_2 | AbilityAttr.ABILITY_HIDDEN;
    sd.passiveAttr = Passive.UNLOCKED | Passive.ENABLED;
    sd.eggMoves = 0b1111;
  } else {
    const defaultAttr =
      DexAttr.NON_SHINY
      | DexAttr.DEFAULT_VARIANT
      | DexAttr.DEFAULT_FORM
      | (species.malePercent === null
        ? 0n
        : species.malePercent > 0
          ? DexAttr.MALE
          : DexAttr.FEMALE);
    dex.seenAttr |= defaultAttr;
    dex.caughtAttr |= defaultAttr;
    sd.abilityAttr |= AbilityAttr.ABILITY_1;
    if (!dex.natureAttr) {
      dex.natureAttr = 1 << (Nature.HARDY + 1);
    }
  }
  if (!dex.caughtCount) {
    dex.caughtCount = 1;
  }
  if (!dex.seenCount) {
    dex.seenCount = 1;
  }
  audioManager.playSound("se/buy");
  saveModSystemData();
  onUpdated?.();
}
