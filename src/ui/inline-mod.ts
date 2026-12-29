import { audioManager } from "#app/global-audio-manager";
import { globalScene } from "#app/global-scene";
import { speciesDataRegistry } from "#app/global-species-data-registry";
import { allAbilities, allBiomes, allMoves } from "#data/data-lists";
import { getLevelTotalExp } from "#data/exp";
import { Gender } from "#data/gender";
import { getNatureName } from "#data/nature";
import { getPokeballName } from "#data/pokeball";
import { AbilityAttr } from "#enums/ability-attr";
import { AbilityId } from "#enums/ability-id";
import { BiomeId } from "#enums/biome-id";
import { Button } from "#enums/buttons";
import { DexAttr } from "#enums/dex-attr";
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
import { getBiomeKey } from "#field/arena";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import type { Variant } from "#sprites/variant";
import { achvs } from "#system/achv";
import type { StarterSpeciesId } from "#types/starter-species-id";
import type { EnemyBattleInfo } from "#ui/enemy-battle-info";
import { ScrollBar } from "#ui/scroll-bar";
import { addTextInputObject, addTextObject, getTextColor } from "#ui/text";
import { addWindow, WindowVariant } from "#ui/ui-theme";
import { getBiomeName, getShinyDescriptor } from "#utils/common";
import { getEnumValues } from "#utils/enums";
import { getPokemonTypeLocaleKey } from "#utils/i18n";
import { toTitleCase } from "#utils/strings";
import i18next from "i18next";
import Phaser from "phaser";
import type InputText from "phaser4-rex-plugins/plugins/inputtext";

// CONSTANTS
const SCREEN_PADDING = 3;
const MAX_VISIBLE_ROWS = 7;
const ROW_HEIGHT = 13;
const MENU_PADDING_X = 6;
const MENU_PADDING_Y = 5;
const SEARCH_ROW_HEIGHT = 15;
const HEADER_ROW_HEIGHT = 13;
const NUMBER_PANEL_MIN_WIDTH = 132;
const NUMBER_PANEL_HEIGHT = 38;
const TEXT_PANEL_WIDTH = 148;
const TEXT_PANEL_HEIGHT = 24;
const MAX_IV = 31;
const MAX_LEVEL = 100000;
const MAX_STAGE = 6;
const MIN_STAGE = -6;
const MAX_PP_UP = 3;
const MAX_FRIENDSHIP = 255;
const MAX_SAFE_COUNT = 999999999;
const DRAG_SCROLL_STEP = 10;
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

export interface InlinePoint {
  x: number;
  y: number;
}

export interface InlineStepChip {
  label: string;
  delta?: number;
  setValue?: number;
  action?: () => number | undefined;
}

export interface InlineNumberConfig {
  pos: InlinePoint;
  title: string;
  value: number;
  min?: number;
  max?: number;
  steps?: InlineStepChip[];
  onChange: (value: number) => void;
}

export interface InlineTextConfig {
  pos: InlinePoint;
  title: string;
  value: string;
  maxLength?: number;
  onReset?: () => string;
  onChange: (value: string) => void;
}

export interface InlineMenuItem {
  label: string | (() => string);
  rightText?: string | (() => string);
  style?: TextStyle | (() => TextStyle);
  searchKey?: string;
  keepOpen?: boolean;
  onSelect: (pos: InlinePoint) => void;
}

export interface InlineMenuConfig {
  pos: InlinePoint;
  title?: string;
  searchable?: boolean;
  width?: number;
  items: InlineMenuItem[];
  onBack?: () => void;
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
    const w = Math.max(textObj.width, 48);
    const h = Math.max(textObj.height, 48);
    if (textObj.input) {
      (textObj.input.hitArea as Phaser.Geom.Rectangle).setTo(0, 0, w, h);
    } else {
      textObj.setInteractive(new Phaser.Geom.Rectangle(0, 0, w, h), Phaser.Geom.Rectangle.Contains);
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
  private sceneRef: unknown = null;
  private root: Phaser.GameObjects.Container | null = null;
  private backdrop: Phaser.GameObjects.Rectangle | null = null;
  private panel: Phaser.GameObjects.Container | null = null;
  private activeInput: InputText | null = null;
  private commitFn: (() => void) | null = null;
  private wheelFn: ((deltaY: number, shiftKey: boolean) => void) | null = null;
  private keyHandler: ((button: Button) => boolean) | null = null;
  private openState = false;
  private domBound = false;

  public isOpen(): boolean {
    return this.openState && !!this.root?.visible;
  }

  private ensureRoot(): Phaser.GameObjects.Container {
    if (!this.domBound && typeof window !== "undefined") {
      this.domBound = true;
      window.addEventListener("keydown", e => {
        if (e.key === "Escape" && this.isOpen()) {
          e.preventDefault();
          e.stopPropagation();
          globalScene.ui?.playSelect();
          this.close(false);
        }
      });
      window.addEventListener(
        "wheel",
        e => {
          if (this.isOpen() && this.wheelFn) {
            e.preventDefault();
            this.wheelFn(e.deltaY, e.shiftKey);
          }
        },
        { passive: false },
      );
    }

    if (this.sceneRef !== globalScene || !this.root?.scene) {
      this.sceneRef = globalScene;
      this.root = globalScene.add.container(0, 0).setName("inline-mod-root").setVisible(false);
      this.backdrop = globalScene.add
        .rectangle(0, 0, globalScene.scaledCanvas.width, globalScene.scaledCanvas.height, 0x000000, 0.001)
        .setOrigin(0)
        .setInteractive();
      this.backdrop.on(
        "pointerdown",
        (_p: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
          event?.stopPropagation();
          this.close(true);
        },
      );
      this.panel = globalScene.add.container(0, 0).setName("inline-mod-panel");
      this.root.add([this.backdrop, this.panel]);
      globalScene.uiContainer.add(this.root);
    }

    globalScene.uiContainer.bringToTop(this.root);
    return this.root;
  }

  private clampPanelPos(pos: InlinePoint, width: number, height: number): InlinePoint {
    const maxW = globalScene.scaledCanvas.width;
    const maxH = globalScene.scaledCanvas.height;
    const x = Phaser.Math.Clamp(pos.x - Math.round(width * 0.35), SCREEN_PADDING, maxW - width - SCREEN_PADDING);
    const y = Phaser.Math.Clamp(pos.y + 4, SCREEN_PADDING, maxH - height - SCREEN_PADDING);
    return { x, y };
  }

  public close(commit = true): void {
    if (!this.openState) {
      return;
    }
    if (commit && this.commitFn) {
      const fn = this.commitFn;
      this.commitFn = null;
      fn();
    } else {
      this.commitFn = null;
    }
    this.openState = false;
    this.wheelFn = null;
    this.keyHandler = null;
    if (this.activeInput) {
      this.activeInput.setBlur();
      this.activeInput = null;
    }
    this.panel?.removeAll(true);
    this.root?.setVisible(false);
  }

  public processInput(button: Button): boolean {
    if (!this.isOpen()) {
      return false;
    }
    const activeEl = typeof document !== "undefined" ? document.activeElement : null;
    if (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement) {
      if (button === Button.SUBMIT) {
        globalScene.ui?.playSelect();
        this.close(true);
      }
      return true;
    }
    if (this.keyHandler) {
      return this.keyHandler(button);
    }
    if (button === Button.CANCEL || button === Button.SUBMIT || button === Button.ACTION) {
      globalScene.ui?.playSelect();
      this.close(button !== Button.CANCEL);
      return true;
    }
    return true;
  }

  public openNumber(config: InlineNumberConfig): void {
    this.ensureRoot();
    this.close(false);
    this.openState = true;
    this.root!.setVisible(true);

    const min = config.min ?? 0;
    const max = config.max ?? MAX_SAFE_COUNT;
    let current = Phaser.Math.Clamp(Math.round(config.value), min, max);

    const steps: InlineStepChip[] = config.steps ?? [
      { label: "0", setValue: min },
      { label: "-10", delta: -10 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
    ];

    const chipLabels = steps.map(s => s.label);
    const estChipsWidth = chipLabels.reduce((acc, l) => acc + l.length * 5 + 9, 8);
    const panelWidth = Math.min(
      globalScene.scaledCanvas.width - SCREEN_PADDING * 2,
      Math.max(NUMBER_PANEL_MIN_WIDTH, estChipsWidth),
    );
    const placed = this.clampPanelPos(config.pos, panelWidth, NUMBER_PANEL_HEIGHT);
    this.panel!.setPosition(placed.x, placed.y);

    const bg = addWindow(0, 0, panelWidth, NUMBER_PANEL_HEIGHT, false, false, 0, 0, WindowVariant.XTHIN);
    bg.setInteractive(new Phaser.Geom.Rectangle(0, 0, panelWidth, NUMBER_PANEL_HEIGHT), Phaser.Geom.Rectangle.Contains);
    bg.on(
      "pointerdown",
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
        event?.stopPropagation();
      },
    );
    this.panel!.add(bg);

    const titleText = addTextObject(5, 4, config.title, TextStyle.SUMMARY_GOLD);
    this.panel!.add(titleText);

    const okBg = addWindow(panelWidth - 21, 3, 17, 14, false, false, 0, 0, WindowVariant.XTHIN);
    const okLabel = addTextObject(panelWidth - 12.5, 4, "OK", TextStyle.SUMMARY_GREEN).setOrigin(0.5, 0);
    bindModTap(okBg, () => {
      globalScene.ui?.playSelect();
      this.close(true);
    }, new Phaser.Geom.Rectangle(0, 0, 17, 14));
    this.panel!.add([okBg, okLabel]);

    const inputX = Math.max(46, Math.min(panelWidth - 76, Math.ceil(titleText.displayWidth) + 9));
    const inputW = Math.max(36, panelWidth - 24 - inputX);
    const inputBg = addWindow(inputX, 3, inputW, 14, false, false, 0, 0, WindowVariant.XTHIN);
    const input = addTextInputObject(inputX + 3, 2, (inputW - 4) * 5.5, 96, TextStyle.TOOLTIP_CONTENT, {
      type: "text",
      maxLength: 12,
    }).setOrigin(0);
    input.text = current.toString();
    this.activeInput = input;
    this.panel!.add([inputBg, input]);

    const applyValue = (nextVal: number, syncInput = true) => {
      const clamped = Phaser.Math.Clamp(Math.round(nextVal), min, max);
      current = clamped;
      if (syncInput && this.activeInput) {
        this.activeInput.text = clamped.toString();
      }
      config.onChange(clamped);
    };

    input.on("textchange", () => {
      const raw = input.text.trim();
      if (raw === "" || raw === "-") {
        return;
      }
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isNaN(parsed)) {
        applyValue(parsed, false);
      }
    });

    this.commitFn = () => {
      const parsed = Number.parseInt(input.text.trim(), 10);
      if (!Number.isNaN(parsed)) {
        applyValue(parsed, false);
      }
    };

    let chipX = 4;
    const availW = panelWidth - 8;
    const perChipExtra = Math.max(
      0,
      Math.floor((availW - steps.reduce((sum, s) => sum + Math.max(16, s.label.length * 4.6 + 6), 0)) / Math.max(steps.length, 1)),
    );

    for (const step of steps) {
      const chipW = Math.max(16, Math.round(step.label.length * 4.6 + 6) + perChipExtra);
      if (chipX + chipW > panelWidth - 3) {
        break;
      }
      const chipBg = addWindow(chipX, 20, chipW, 14, false, false, 0, 0, WindowVariant.XTHIN);
      const chipText = addTextObject(chipX + chipW / 2, 21, step.label, TextStyle.WINDOW).setOrigin(0.5, 0);
      bindModTap(
        chipBg,
        () => {
          globalScene.ui?.playSelect();
          if (step.action) {
            const acted = step.action();
            if (acted !== undefined) {
              applyValue(acted, true);
            }
            return;
          }
          if (step.setValue !== undefined) {
            applyValue(step.setValue, true);
          } else if (step.delta !== undefined) {
            applyValue(current + step.delta, true);
          }
        },
        new Phaser.Geom.Rectangle(0, 0, chipW, 14),
      );
      this.panel!.add([chipBg, chipText]);
      chipX += chipW + 2;
    }

    this.wheelFn = (deltaY, shiftKey) => {
      const stepSize = shiftKey ? 10 : 1;
      applyValue(current + (deltaY < 0 ? stepSize : -stepSize), true);
      globalScene.ui?.playSelect();
    };

    this.keyHandler = button => {
      switch (button) {
        case Button.LEFT:
        case Button.DOWN:
          applyValue(current - (button === Button.DOWN ? 10 : 1), true);
          globalScene.ui?.playSelect();
          return true;
        case Button.RIGHT:
        case Button.UP:
          applyValue(current + (button === Button.UP ? 10 : 1), true);
          globalScene.ui?.playSelect();
          return true;
        case Button.ACTION:
        case Button.SUBMIT:
          globalScene.ui?.playSelect();
          this.close(true);
          return true;
        case Button.CANCEL:
          globalScene.ui?.playSelect();
          this.close(false);
          return true;
      }
      return true;
    };
  }

  public openText(config: InlineTextConfig): void {
    this.ensureRoot();
    this.close(false);
    this.openState = true;
    this.root!.setVisible(true);

    const hasReset = !!config.onReset;
    const panelWidth = hasReset ? TEXT_PANEL_WIDTH + 22 : TEXT_PANEL_WIDTH;
    const placed = this.clampPanelPos(config.pos, panelWidth, TEXT_PANEL_HEIGHT);
    this.panel!.setPosition(placed.x, placed.y);

    const bg = addWindow(0, 0, panelWidth, TEXT_PANEL_HEIGHT, false, false, 0, 0, WindowVariant.XTHIN);
    bg.setInteractive(new Phaser.Geom.Rectangle(0, 0, panelWidth, TEXT_PANEL_HEIGHT), Phaser.Geom.Rectangle.Contains);
    bg.on(
      "pointerdown",
      (_p: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
        event?.stopPropagation();
      },
    );
    this.panel!.add(bg);

    const titleText = addTextObject(5, 5, config.title, TextStyle.SUMMARY_GOLD);
    this.panel!.add(titleText);

    const rightReserve = hasReset ? 42 : 21;
    const inputX = Math.min(54, Math.ceil(titleText.displayWidth) + 8);
    const inputW = Math.max(44, panelWidth - rightReserve - inputX);

    const inputBg = addWindow(inputX, 4, inputW, 15, false, false, 0, 0, WindowVariant.XTHIN);
    const input = addTextInputObject(inputX + 3, 3, (inputW - 4) * 5.5, 96, TextStyle.TOOLTIP_CONTENT, {
      type: "text",
      maxLength: config.maxLength ?? 18,
    }).setOrigin(0);
    input.text = config.value;
    this.activeInput = input;
    this.panel!.add([inputBg, input]);

    setTimeout(() => {
      if (this.activeInput === input) {
        input.setFocus();
      }
    }, 40);

    if (hasReset) {
      const rstBg = addWindow(panelWidth - 40, 4, 18, 15, false, false, 0, 0, WindowVariant.XTHIN);
      const rstText = addTextObject(panelWidth - 31, 5, "CLR", TextStyle.SUMMARY_PINK).setOrigin(0.5, 0);
      bindModTap(
        rstBg,
        () => {
          globalScene.ui?.playSelect();
          const resetVal = config.onReset!();
          input.text = resetVal;
          config.onChange(resetVal);
          this.close(false);
        },
        new Phaser.Geom.Rectangle(0, 0, 18, 15),
      );
      this.panel!.add([rstBg, rstText]);
    }

    const okBg = addWindow(panelWidth - 20, 4, 16, 15, false, false, 0, 0, WindowVariant.XTHIN);
    const okText = addTextObject(panelWidth - 12, 5, "OK", TextStyle.SUMMARY_GREEN).setOrigin(0.5, 0);
    bindModTap(
      okBg,
      () => {
        globalScene.ui?.playSelect();
        this.close(true);
      },
      new Phaser.Geom.Rectangle(0, 0, 16, 15),
    );
    this.panel!.add([okBg, okText]);

    this.commitFn = () => {
      config.onChange(input.text.trim());
    };
  }

  public openMenu(config: InlineMenuConfig): void {
    this.ensureRoot();
    this.close(false);
    this.openState = true;
    this.root!.setVisible(true);

    const useSearch = config.searchable ?? config.items.length > 8;
    const hasHeader = !!config.title || !!config.onBack;
    const visibleRows = Math.min(MAX_VISIBLE_ROWS, Math.max(1, config.items.length));
    const topOffset = MENU_PADDING_Y + (hasHeader ? HEADER_ROW_HEIGHT : 0) + (useSearch ? SEARCH_ROW_HEIGHT : 0);
    const panelWidth = config.width ?? 148;
    const panelHeight = topOffset + visibleRows * ROW_HEIGHT + MENU_PADDING_Y;

    const placed = this.clampPanelPos(config.pos, panelWidth, panelHeight);
    this.panel!.setPosition(placed.x, placed.y);

    const bg = addWindow(0, 0, panelWidth, panelHeight, false, false, 0, 0, WindowVariant.XTHIN);
    bg.setInteractive(new Phaser.Geom.Rectangle(0, 0, panelWidth, panelHeight), Phaser.Geom.Rectangle.Contains);

    let filteredItems = config.items.slice();
    let scrollOffset = 0;
    let cursorIndex = 0;
    let dragStartY: number | null = null;
    let dragAccum = 0;
    let didDrag = false;

    bg.on(
      "pointerdown",
      (pointer: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
        event?.stopPropagation();
        dragStartY = pointer.y;
        dragAccum = 0;
        didDrag = false;
      },
    );
    bg.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (dragStartY === null || !pointer.isDown) {
        return;
      }
      const dy = (dragStartY - pointer.y) / 6;
      dragStartY = pointer.y;
      dragAccum += dy;
      if (Math.abs(dragAccum) >= DRAG_SCROLL_STEP) {
        const steps = Math.trunc(dragAccum / DRAG_SCROLL_STEP);
        dragAccum -= steps * DRAG_SCROLL_STEP;
        didDrag = true;
        setScroll(scrollOffset + steps);
      }
    });
    bg.on("pointerup", () => {
      dragStartY = null;
    });
    this.panel!.add(bg);

    let curY = MENU_PADDING_Y;

    if (hasHeader) {
      if (config.onBack) {
        const backText = addTextObject(MENU_PADDING_X, curY, "< Back", TextStyle.SUMMARY_BLUE);
        bindTextTap(backText, () => {
          globalScene.ui?.playSelect();
          config.onBack!();
        });
        this.panel!.add(backText);
      }
      if (config.title) {
        const titleX = config.onBack ? MENU_PADDING_X + 32 : MENU_PADDING_X;
        const titleObj = addTextObject(titleX, curY, config.title, TextStyle.SUMMARY_GOLD);
        this.panel!.add(titleObj);
      }
      const closeLabel = addTextObject(panelWidth - MENU_PADDING_X, curY, "X", TextStyle.SUMMARY_PINK).setOrigin(1, 0);
      bindModTap(
        closeLabel,
        () => {
          globalScene.ui?.playSelect();
          this.close(false);
        },
        new Phaser.Geom.Rectangle(-24, -12, 80, 72),
      );
      this.panel!.add(closeLabel);
      curY += HEADER_ROW_HEIGHT;
    }

    if (useSearch) {
      const searchW = panelWidth - MENU_PADDING_X * 2;
      const searchBg = addWindow(MENU_PADDING_X, curY - 1, searchW, 13, false, false, 0, 0, WindowVariant.XTHIN);
      const searchInput = addTextInputObject(
        MENU_PADDING_X + 3,
        curY - 2,
        (searchW - 5) * 5.5,
        90,
        TextStyle.TOOLTIP_CONTENT,
        {
          type: "text",
          placeholder: "Filter...",
          maxLength: 24,
        },
      ).setOrigin(0);
      this.activeInput = searchInput;
      this.panel!.add([searchBg, searchInput]);

      searchInput.on("textchange", () => {
        const q = searchInput.text.trim().toLowerCase();
        filteredItems = q
          ? config.items.filter(it => {
              const lbl = typeof it.label === "function" ? it.label() : it.label;
              const key = (it.searchKey ?? lbl).toLowerCase();
              return key.includes(q);
            })
          : config.items.slice();
        scrollOffset = 0;
        cursorIndex = 0;
        renderRows();
      });

      curY += SEARCH_ROW_HEIGHT;
    }

    const cursorSprite = globalScene.add.image(MENU_PADDING_X + 3, curY + 5, "cursor").setScale(0.85);
    this.panel!.add(cursorSprite);

    const scrollBar = new ScrollBar(
      panelWidth - 6,
      curY,
      3,
      visibleRows * ROW_HEIGHT - 2,
      visibleRows,
    );
    this.panel!.add(scrollBar);

    const rowBgs: Phaser.GameObjects.Rectangle[] = [];
    const rowLeftTexts: Phaser.GameObjects.Text[] = [];
    const rowRightTexts: Phaser.GameObjects.Text[] = [];

    const rightEdgeX = panelWidth - (config.items.length > visibleRows ? 10 : MENU_PADDING_X);

    for (let r = 0; r < visibleRows; r++) {
      const rowY = curY + r * ROW_HEIGHT;
      const hitRect = globalScene.add
        .rectangle(MENU_PADDING_X, rowY, panelWidth - MENU_PADDING_X * 2 - 4, ROW_HEIGHT, 0xffffff, 0.001)
        .setOrigin(0)
        .setInteractive();
      const leftText = addTextObject(MENU_PADDING_X + 8, rowY, "", TextStyle.WINDOW);
      const rightText = addTextObject(rightEdgeX, rowY, "", TextStyle.SETTINGS_VALUE).setOrigin(1, 0);

      hitRect.on("pointerover", () => {
        const idx = scrollOffset + r;
        if (idx < filteredItems.length && cursorIndex !== r) {
          cursorIndex = r;
          updateCursor();
        }
      });
      hitRect.on(
        "pointerup",
        (pointer: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
          event?.stopPropagation();
          if (didDrag) {
            didDrag = false;
            return;
          }
          const idx = scrollOffset + r;
          const item = filteredItems[idx];
          if (!item) {
            return;
          }
          cursorIndex = r;
          updateCursor();
          activateItem(item, getScaledPointer(pointer));
        },
      );

      rowBgs.push(hitRect);
      rowLeftTexts.push(leftText);
      rowRightTexts.push(rightText);
      this.panel!.add([hitRect, leftText, rightText]);
    }

    const updateCursor = () => {
      const valid = filteredItems.length > 0;
      cursorSprite.setVisible(valid);
      if (valid) {
        cursorIndex = Phaser.Math.Clamp(cursorIndex, 0, Math.min(visibleRows, filteredItems.length) - 1);
        cursorSprite.setY(curY + cursorIndex * ROW_HEIGHT + 5.5);
      }
    };

    const setScroll = (nextOffset: number) => {
      const maxOffset = Math.max(0, filteredItems.length - visibleRows);
      const clamped = Phaser.Math.Clamp(nextOffset, 0, maxOffset);
      if (clamped !== scrollOffset) {
        scrollOffset = clamped;
        renderRows();
      }
    };

    const renderRows = () => {
      scrollBar.setTotalRows(filteredItems.length);
      scrollBar.setScrollCursor(scrollOffset);
      scrollBar.setVisible(filteredItems.length > visibleRows);

      for (let r = 0; r < visibleRows; r++) {
        const item = filteredItems[scrollOffset + r];
        if (!item) {
          rowBgs[r].setVisible(false);
          rowLeftTexts[r].setVisible(false);
          rowRightTexts[r].setVisible(false);
          continue;
        }
        rowBgs[r].setVisible(true);
        const lbl = typeof item.label === "function" ? item.label() : item.label;
        const rTxt = typeof item.rightText === "function" ? item.rightText() : (item.rightText ?? "");
        const style = typeof item.style === "function" ? item.style() : (item.style ?? TextStyle.WINDOW);

        rowLeftTexts[r]
          .setText(lbl)
          .setColor(getTextColor(style, false))
          .setShadowColor(getTextColor(style, true))
          .setVisible(true);
        rowRightTexts[r].setText(rTxt).setVisible(rTxt.length > 0);
      }
      updateCursor();
    };

    const activateItem = (item: InlineMenuItem, triggerPos: InlinePoint) => {
      globalScene.ui?.playSelect();
      if (item.keepOpen) {
        item.onSelect(triggerPos);
        if (this.isOpen()) {
          renderRows();
        }
      } else {
        this.close(false);
        item.onSelect(triggerPos);
      }
    };

    renderRows();

    this.wheelFn = deltaY => {
      setScroll(scrollOffset + (deltaY > 0 ? 1 : -1));
    };

    this.keyHandler = button => {
      switch (button) {
        case Button.UP:
          if (cursorIndex > 0) {
            cursorIndex--;
            updateCursor();
            globalScene.ui?.playSelect();
          } else if (scrollOffset > 0) {
            setScroll(scrollOffset - 1);
            globalScene.ui?.playSelect();
          }
          return true;
        case Button.DOWN: {
          const maxCursor = Math.min(visibleRows, filteredItems.length) - 1;
          if (cursorIndex < maxCursor) {
            cursorIndex++;
            updateCursor();
            globalScene.ui?.playSelect();
          } else if (scrollOffset + visibleRows < filteredItems.length) {
            setScroll(scrollOffset + 1);
            globalScene.ui?.playSelect();
          }
          return true;
        }
        case Button.ACTION:
        case Button.SUBMIT: {
          const item = filteredItems[scrollOffset + cursorIndex];
          if (item) {
            activateItem(item, placed);
          }
          return true;
        }
        case Button.CANCEL:
          globalScene.ui?.playSelect();
          if (config.onBack) {
            config.onBack();
          } else {
            this.close(false);
          }
          return true;
      }
      return true;
    };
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

export function cyclePokemonShiny(pokemon: Pokemon, fusion = false, onUpdated?: () => void): void {
  if (fusion && pokemon.isFusion()) {
    if (!pokemon.fusionShiny) {
      pokemon.fusionShiny = true;
      pokemon.fusionVariant = 0;
    } else if (pokemon.fusionVariant < 2) {
      pokemon.fusionVariant = (pokemon.fusionVariant + 1) as Variant;
    } else {
      pokemon.fusionShiny = false;
      pokemon.fusionVariant = 0;
    }
    if (pokemon.fusionShiny) {
      audioManager.playSound("se/sparkle");
    } else {
      globalScene.ui?.playSelect();
    }
  } else {
    if (!pokemon.shiny) {
      pokemon.shiny = true;
      pokemon.variant = 0;
    } else if (pokemon.variant < 2) {
      pokemon.variant = (pokemon.variant + 1) as Variant;
    } else {
      pokemon.shiny = false;
      pokemon.variant = 0;
    }
    if (pokemon.shiny) {
      audioManager.playSound("se/sparkle");
    } else {
      globalScene.ui?.playSelect();
    }
  }
  refreshPokemonVisuals(pokemon, onUpdated);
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
  pokemon.hp = clamped;
  if (clamped > 0 && wasFainted) {
    pokemon.resetStatus(true, false, false, false);
    if (pokemon.isOnField()) {
      pokemon.setVisible(true);
      pokemon.setAlpha(1);
    }
  } else if (clamped === 0) {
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
}

export function setPokemonLevel(pokemon: Pokemon, nextLevel: number, onUpdated?: () => void): void {
  const clamped = Phaser.Math.Clamp(Math.round(nextLevel), 1, MAX_LEVEL);
  const oldMax = Math.max(1, pokemon.getMaxHp());
  const wasAlive = pokemon.hp > 0;
  const ratio = pokemon.hp / oldMax;
  pokemon.level = clamped;
  pokemon.exp = getLevelTotalExp(clamped, pokemon.species.growthRate);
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

export async function switchBattleBiome(nextBiome: BiomeId, onUpdated?: () => void): Promise<void> {
  if (!globalScene.arena || globalScene.arena.biomeId === nextBiome) {
    return;
  }
  await globalScene.loadBiomeAssets(nextBiome);
  const faints = globalScene.arena.playerFaints;
  globalScene.newArena(nextBiome, faints);
  const biomeKey = getBiomeKey(nextBiome);
  globalScene.arenaBg.setTexture(`${biomeKey}_bg`);
  globalScene.arenaBgTransition.setVisible(false);
  globalScene.arenaPlayerTransition.setVisible(false);
  globalScene.arena.init();
  globalScene.playBgm();
  globalScene.updateBiomeWaveText();
  onUpdated?.();
}

export function openBiomePicker(pos: InlinePoint, onUpdated?: () => void): void {
  const biomeValues = getEnumValues(BiomeId).filter(b => allBiomes.has(b));
  inlineMod.openMenu({
    pos,
    title: "Biome",
    searchable: true,
    width: 152,
    items: biomeValues.map(b => ({
      label: getBiomeName(b),
      rightText: () => (globalScene.arena?.biomeId === b ? "*" : ""),
      style: () => (globalScene.arena?.biomeId === b ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => {
        switchBattleBiome(b, onUpdated);
      },
    })),
  });
}

export function openWaveEditor(pos: InlinePoint, onUpdated?: () => void): void {
  if (!globalScene.currentBattle) {
    return;
  }
  inlineMod.openNumber({
    pos,
    title: "Wave",
    value: globalScene.currentBattle.waveIndex,
    min: 1,
    max: MAX_LEVEL,
    steps: [
      { label: "-10", delta: -10 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
      {
        label: "Biome",
        action: () => {
          openBiomePicker(pos, onUpdated);
          return undefined;
        },
      },
    ],
    onChange: val => {
      globalScene.currentBattle.waveIndex = val;
      globalScene.updateBiomeWaveText();
      onUpdated?.();
    },
  });
}

export function openMoneyEditor(pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openNumber({
    pos,
    title: "Money",
    value: globalScene.money ?? 0,
    min: 0,
    max: Number.MAX_SAFE_INTEGER,
    steps: [
      { label: "0", setValue: 0 },
      { label: "+1K", delta: 1000 },
      { label: "+10K", delta: 10000 },
      { label: "+100K", delta: 100000 },
      { label: "MAX", setValue: 999999999 },
    ],
    onChange: val => {
      const increased = val >= (globalScene.money ?? 0);
      globalScene.money = val;
      globalScene.updateMoneyText();
      globalScene.animateMoneyChanged(increased);
      onUpdated?.();
    },
  });
}

export function openPokemonHpEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  const maxHp = pokemon.getMaxHp();
  inlineMod.openNumber({
    pos,
    title: "HP",
    value: pokemon.hp,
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
  });
}

export function openPokemonLevelEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  inlineMod.openNumber({
    pos,
    title: "Lv",
    value: pokemon.level,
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
  });
}

export function openPokemonIvEditor(
  pokemon: Pokemon,
  stat: PermanentStat,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  inlineMod.openNumber({
    pos,
    title: `${i18next.t(getStatKey(stat))} IV`,
    value: pokemon.ivs[stat],
    min: 0,
    max: MAX_IV,
    steps: [
      { label: "0", setValue: 0 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "31", setValue: MAX_IV },
      {
        label: "ALL31",
        action: () => {
          setAllPokemonIvs(pokemon, MAX_IV, onUpdated);
          if (onBack) {
            onBack();
            return undefined;
          }
          return MAX_IV;
        },
      },
    ],
    onChange: val => setPokemonIv(pokemon, stat, val, onUpdated),
  });
}

export function openPokemonIvsMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  inlineMod.openMenu({
    pos,
    title: "IVs",
    searchable: false,
    width: 142,
    onBack,
    items: [
      {
        label: "Max All IVs",
        rightText: "31",
        style: TextStyle.SUMMARY_GOLD,
        keepOpen: true,
        onSelect: () => setAllPokemonIvs(pokemon, MAX_IV, onUpdated),
      },
      {
        label: "Zero All IVs",
        rightText: "0",
        keepOpen: true,
        onSelect: () => setAllPokemonIvs(pokemon, 0, onUpdated),
      },
      ...PERMANENT_STATS.map(stat => ({
        label: i18next.t(getStatKey(stat)),
        rightText: () => `${pokemon.ivs[stat]}/31`,
        style: () => (pokemon.ivs[stat] === MAX_IV ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
        onSelect: () =>
          openPokemonIvEditor(pokemon, stat, pos, onUpdated, () => openPokemonIvsMenu(pokemon, pos, onUpdated, onBack)),
      })),
    ],
  });
}

export function openMovePicker(
  pokemon: Pokemon,
  slotIndex: number,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const validMoves = allMoves.filter(m => m && m.id !== MoveId.NONE && m.name && !m.name.endsWith(" (N)"));
  const items: InlineMenuItem[] = [];
  if (slotIndex < pokemon.moveset.length && pokemon.moveset.length > 1) {
    items.push({
      label: "(Empty Slot)",
      style: TextStyle.SUMMARY_PINK,
      onSelect: () => {
        pokemon.moveset.splice(slotIndex, 1);
        onUpdated?.();
        onBack?.();
      },
    });
  }
  for (const move of validMoves) {
    items.push({
      label: move.name,
      rightText: `${move.pp}PP`,
      searchKey: `${move.name} ${PokemonType[move.type] ?? ""}`,
      style: () =>
        pokemon.moveset[slotIndex]?.moveId === move.id ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW,
      onSelect: () => {
        const prevPpUp = pokemon.moveset[slotIndex]?.ppUp ?? 0;
        const pm = new PokemonMove(move.id, 0, prevPpUp);
        if (slotIndex < pokemon.moveset.length) {
          pokemon.moveset[slotIndex] = pm;
        } else {
          pokemon.moveset.push(pm);
        }
        pokemon.loadAssets(false);
        onUpdated?.();
        onBack?.();
      },
    });
  }
  inlineMod.openMenu({
    pos,
    title: `Slot ${slotIndex + 1} Move`,
    searchable: true,
    width: 164,
    onBack,
    items,
  });
}

export function openMovePpEditor(
  pokemon: Pokemon,
  slotIndex: number,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const move = pokemon.moveset[slotIndex];
  if (!move) {
    return;
  }
  const curPp = move.getMovePp() - move.ppUsed;
  inlineMod.openNumber({
    pos,
    title: `${move.getName()} PP`,
    value: curPp,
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
  });
}

export function openPokemonMovesMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const items: InlineMenuItem[] = [
    {
      label: "Restore All PP",
      style: TextStyle.SUMMARY_GREEN,
      keepOpen: true,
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
      keepOpen: true,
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
      onSelect: () => {
        const m = pokemon.moveset[i];
        if (!m) {
          openMovePicker(pokemon, i, pos, onUpdated, () => openPokemonMovesMenu(pokemon, pos, onUpdated, onBack));
          return;
        }
        inlineMod.openMenu({
          pos,
          title: m.getName(),
          searchable: false,
          width: 150,
          onBack: () => openPokemonMovesMenu(pokemon, pos, onUpdated, onBack),
          items: [
            {
              label: "Change Move...",
              onSelect: () =>
                openMovePicker(pokemon, i, pos, onUpdated, () =>
                  openPokemonMovesMenu(pokemon, pos, onUpdated, onBack),
                ),
            },
            {
              label: "Edit PP / Max PP...",
              rightText: () => `${m.getMovePp() - m.ppUsed}/${m.getMovePp()}`,
              onSelect: () => openMovePpEditor(pokemon, i, pos, onUpdated),
            },
            {
              label: "Cycle PP Ups",
              rightText: () => `+${m.ppUp}`,
              keepOpen: true,
              onSelect: () => {
                m.maxPpOverride = undefined;
                m.ppUp = (m.ppUp + 1) % (MAX_PP_UP + 1);
                m.ppUsed = Math.min(m.ppUsed, m.getMovePp());
                onUpdated?.();
              },
            },
          ],
        });
      },
    });
  }

  inlineMod.openMenu({
    pos,
    title: "Moves & PP",
    searchable: false,
    width: 162,
    onBack,
    items,
  });
}

export function openPokemonStagesMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const setStage = (stat: BattleStat, val: number) => {
    pokemon.setStatStage(stat, val);
    pokemon.updateInfo(true);
    onUpdated?.();
  };

  inlineMod.openMenu({
    pos,
    title: "Stat Stages",
    searchable: false,
    width: 146,
    onBack,
    items: [
      {
        label: "Max All (+6)",
        style: TextStyle.SUMMARY_GOLD,
        keepOpen: true,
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
        keepOpen: true,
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
        onSelect: () =>
          inlineMod.openNumber({
            pos,
            title: i18next.t(getStatKey(stat)),
            value: pokemon.getStatStage(stat),
            min: MIN_STAGE,
            max: MAX_STAGE,
            steps: [
              { label: "-6", setValue: MIN_STAGE },
              { label: "-1", delta: -1 },
              { label: "0", setValue: 0 },
              { label: "+1", delta: 1 },
              { label: "+6", setValue: MAX_STAGE },
            ],
            onChange: val => setStage(stat, val),
          }),
      })),
    ],
  });
}

export function openPokemonNaturePicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const natures = getEnumValues(Nature);
  inlineMod.openMenu({
    pos,
    title: "Nature",
    searchable: true,
    width: 164,
    onBack,
    items: natures.map(n => ({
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
        onBack?.();
      },
    })),
  });
}

export function openPokemonAbilityPicker(
  pokemon: Pokemon,
  passive: boolean,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const validAbilities = allAbilities.filter(a => a && a.id !== AbilityId.NONE && a.name && !a.name.endsWith(" (N)"));
  const items: InlineMenuItem[] = [];

  if (passive) {
    items.push({
      label: () => `Passive: ${pokemon.passive ? "Enabled" : "Disabled"}`,
      style: () => (pokemon.passive ? TextStyle.SUMMARY_GREEN : TextStyle.SUMMARY_PINK),
      keepOpen: true,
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
      onSelect: () => {
        pokemon.passive = true;
        pokemon.customPokemonData.passive = -1;
        if (pokemon.summonData) {
          pokemon.summonData.passiveAbility = AbilityId.NONE;
        }
        onUpdated?.();
        onBack?.();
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
          onBack?.();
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
        onBack?.();
      },
    });
  }

  inlineMod.openMenu({
    pos,
    title: passive ? "Passive Ability" : "Ability",
    searchable: true,
    width: 164,
    onBack,
    items,
  });
}

export function openPokemonTeraMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  if (globalScene.gameData && !Object.hasOwn(globalScene.gameData.achvUnlocks, achvs.TERASTALLIZE.id)) {
    globalScene.gameData.achvUnlocks[achvs.TERASTALLIZE.id] = Date.now();
  }
  inlineMod.openMenu({
    pos,
    title: "Tera",
    searchable: true,
    width: 148,
    onBack,
    items: [
      {
        label: () => `Terastallized: ${pokemon.isTerastallized ? "ON" : "OFF"}`,
        style: () => (pokemon.isTerastallized ? TextStyle.SUMMARY_GOLD : TextStyle.SUMMARY_BLUE),
        keepOpen: true,
        onSelect: () => {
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
            pokemon.teraType = t;
            pokemon.updateRenderNodeData();
            onUpdated?.();
            onBack?.();
          },
        };
      }),
    ],
  });
}

export function openPokemonPokeballPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const balls = getEnumValues(PokeballType);
  inlineMod.openMenu({
    pos,
    title: "Pokeball",
    searchable: false,
    width: 138,
    onBack,
    items: balls.map(pb => ({
      label: getPokeballName(pb),
      rightText: () => (pokemon.pokeball === pb ? "*" : ""),
      style: () => (pokemon.pokeball === pb ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => {
        pokemon.pokeball = pb;
        onUpdated?.();
        onBack?.();
      },
    })),
  });
}

export function openPokemonSpeciesPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const allSpecies = speciesDataRegistry.getAllSpecies();
  inlineMod.openMenu({
    pos,
    title: "Species",
    searchable: true,
    width: 164,
    onBack,
    items: allSpecies.map(sp => ({
      label: `#${sp.speciesId} ${sp.name}`,
      rightText: () => (pokemon.species.speciesId === sp.speciesId ? "*" : ""),
      style: () => (pokemon.species.speciesId === sp.speciesId ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      searchKey: `${sp.speciesId} ${sp.name}`,
      onSelect: async () => {
        pokemon.species = sp;
        pokemon.formIndex = 0;
        pokemon.abilityIndex = Math.min(pokemon.abilityIndex, Math.max(0, sp.getAbilityCount() - 1));
        pokemon.generateName();
        pokemon.exp = getLevelTotalExp(pokemon.level, sp.growthRate);
        pokemon.calculateStats();
        pokemon.hp = Math.min(pokemon.getMaxHp(), Math.max(1, pokemon.hp));
        pokemon.setScale(pokemon.getSpriteScale());
        await refreshPokemonVisuals(pokemon, onUpdated);
        globalScene.updateFieldScale?.();
      },
    })),
  });
}

export function openPokemonFormPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
  onBack?: () => void,
): void {
  const forms = pokemon.species.forms;
  if (!forms || forms.length <= 1) {
    return;
  }
  inlineMod.openMenu({
    pos,
    title: "Form",
    searchable: forms.length > 8,
    width: 156,
    onBack,
    items: forms.map((f, idx) => {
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
          pokemon.hp = Math.min(pokemon.getMaxHp(), Math.max(1, pokemon.hp));
          pokemon.setScale(pokemon.getSpriteScale());
          await refreshPokemonVisuals(pokemon, onUpdated);
          globalScene.updateFieldScale?.();
          onBack?.();
        },
      };
    }),
  });
}

export function openPokemonQuickMod(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  const reopen = () => openPokemonQuickMod(pokemon, pos, onUpdated);

  const items: InlineMenuItem[] = [
    {
      label: "Shiny",
      rightText: () => describeShinyState(pokemon.shiny, pokemon.variant),
      style: () => (pokemon.shiny ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      keepOpen: true,
      onSelect: () => cyclePokemonShiny(pokemon, false, onUpdated),
    },
  ];

  if (pokemon.isFusion()) {
    items.push({
      label: "Fusion Shiny",
      rightText: () => describeShinyState(pokemon.fusionShiny, pokemon.fusionVariant),
      style: () => (pokemon.fusionShiny ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      keepOpen: true,
      onSelect: () => cyclePokemonShiny(pokemon, true, onUpdated),
    });
  }

  items.push(
    {
      label: "HP",
      rightText: () => `${pokemon.hp}/${pokemon.getMaxHp()}`,
      onSelect: () => openPokemonHpEditor(pokemon, pos, onUpdated),
    },
    {
      label: "Level",
      rightText: () => `${pokemon.level}`,
      onSelect: () => openPokemonLevelEditor(pokemon, pos, onUpdated),
    },
    {
      label: "Status",
      rightText: () => (pokemon.status ? StatusEffect[pokemon.status.effect] : "NONE"),
      keepOpen: true,
      onSelect: () => cyclePokemonStatus(pokemon, onUpdated),
    },
    {
      label: "Moves & PP",
      rightText: () => `${pokemon.moveset.length}/4 >`,
      onSelect: () => openPokemonMovesMenu(pokemon, pos, onUpdated, reopen),
    },
    {
      label: "IVs",
      rightText: () => `${pokemon.ivs.reduce((a, b) => a + b, 0)}/186 >`,
      onSelect: () => openPokemonIvsMenu(pokemon, pos, onUpdated, reopen),
    },
    {
      label: "Stat Stages",
      rightText: ">",
      onSelect: () => openPokemonStagesMenu(pokemon, pos, onUpdated, reopen),
    },
    {
      label: "Ability",
      rightText: () => pokemon.getAbility(true).name,
      onSelect: () => openPokemonAbilityPicker(pokemon, false, pos, onUpdated, reopen),
    },
    {
      label: "Passive",
      rightText: () => (pokemon.hasPassive() ? pokemon.getPassiveAbility().name : "OFF"),
      onSelect: () => openPokemonAbilityPicker(pokemon, true, pos, onUpdated, reopen),
    },
    {
      label: "Nature",
      rightText: () => getNatureName(pokemon.getNature(), false, true, true),
      onSelect: () => openPokemonNaturePicker(pokemon, pos, onUpdated, reopen),
    },
    {
      label: "Tera",
      rightText: () =>
        `${toTitleCase(i18next.t(getPokemonTypeLocaleKey(pokemon.getTeraType())))}${pokemon.isTerastallized ? "*" : ""}`,
      onSelect: () => openPokemonTeraMenu(pokemon, pos, onUpdated, reopen),
    },
    {
      label: "Gender",
      rightText: () => Gender[pokemon.gender] ?? "NONE",
      keepOpen: true,
      onSelect: () => cyclePokemonGender(pokemon, onUpdated),
    },
    {
      label: "Friendship",
      rightText: () => `${pokemon.friendship ?? 0}`,
      onSelect: () =>
        inlineMod.openNumber({
          pos,
          title: "Friendship",
          value: pokemon.friendship ?? 0,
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
        }),
    },
    {
      label: "Pokerus",
      rightText: () => (pokemon.pokerus ? "ON" : "OFF"),
      style: () => (pokemon.pokerus ? TextStyle.SUMMARY_PINK : TextStyle.WINDOW),
      keepOpen: true,
      onSelect: () => {
        pokemon.pokerus = !pokemon.pokerus;
        onUpdated?.();
      },
    },
  );

  if (pokemon.species.forms && pokemon.species.forms.length > 1) {
    items.push({
      label: "Form",
      rightText: ">",
      onSelect: () => openPokemonFormPicker(pokemon, pos, onUpdated, reopen),
    });
  }

  items.push({
    label: "Species",
    rightText: () => pokemon.species.name,
    onSelect: () => openPokemonSpeciesPicker(pokemon, pos, onUpdated, reopen),
  });

  if (pokemon.isPlayer() && globalScene.gameData) {
    const rootId = pokemon.species.getRootSpeciesId();
    items.push({
      label: "Candies",
      rightText: () => `x${globalScene.gameData.starterData[rootId]?.candyCount ?? 0}`,
      onSelect: () => openSpeciesCandyEditor(rootId, pos, onUpdated),
    });
  }

  if (pokemon.isEnemy()) {
    const enemy = pokemon as EnemyPokemon;
    items.push({
      label: "Boss Bars",
      rightText: () => `${enemy.bossSegments || 0}`,
      onSelect: () =>
        inlineMod.openNumber({
          pos,
          title: "Boss Bars",
          value: enemy.bossSegments || 0,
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
        }),
    });
  }

  inlineMod.openMenu({
    pos,
    title: pokemon.getNameToRender({ prependFormName: false }),
    searchable: false,
    width: 162,
    items,
  });
}

export function openSpeciesCandyEditor(
  starterId: StarterSpeciesId,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const sd = globalScene.gameData?.starterData[starterId];
  if (!sd) {
    return;
  }
  inlineMod.openNumber({
    pos,
    title: "Candies",
    value: sd.candyCount,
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
  });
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
