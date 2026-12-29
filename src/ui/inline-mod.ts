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
import { UiMode } from "#enums/ui-mode";
import type { EnemyPokemon, Pokemon } from "#field/pokemon";
import type { ModifierType } from "#modifiers/modifier-type";
import { PokemonMove } from "#moves/pokemon-move";
import type { Variant } from "#sprites/variant";
import { achvs } from "#system/achv";
import type { StarterSpeciesId } from "#types/starter-species-id";
import type { EnemyBattleInfo } from "#ui/enemy-battle-info";
import type { ModifierSelectUiHandler } from "#ui/modifier-select-ui-handler";
import { addTextInputObject, addTextObject, getModifierTierTextTint, getTextColor } from "#ui/text";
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
const FIELD_HEIGHT = 18;
const CONTROL_WIDTH = 19;
const NUMBER_WIDTH = 66;
const NAME_WIDTH = 110;
const FIELD_GAP = 2;
const ITEM_SEARCH_WIDTH = 156;
const ITEM_ROW_HEIGHT = 15;
const ITEM_ROWS = 5;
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
  onSelect: (pos: InlinePoint) => void;
}

export interface InlineMenuConfig {
  pos: InlinePoint;
  title?: string;
  searchable?: boolean;
  width?: number;
  items: InlineMenuItem[];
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
  private panel: Phaser.GameObjects.Container | null = null;
  private activeInput: InputText | null = null;
  private commitFn: ((value: string) => void) | null = null;
  private step: ((delta: number) => void) | null = null;
  private scroll: ((delta: number) => void) | null = null;
  private openState = false;
  private domBound = false;

  public isOpen(): boolean {
    return this.openState && !!this.root?.visible;
  }

  private ensureRoot(): Phaser.GameObjects.Container {
    if (!this.domBound && typeof window !== "undefined") {
      this.domBound = true;
      window.addEventListener("keydown", e => {
        if (!this.isOpen() || e.isComposing) {
          return;
        }
        if (e.key === "Escape" || e.key === "Enter") {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close(e.key === "Enter");
        } else if (this.step && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.step((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
        } else if (e.target === this.activeInput?.node) {
          e.stopPropagation();
        }
      }, true);
      window.addEventListener("wheel", e => {
        if (this.isOpen() && this.step && e.deltaY) {
          e.preventDefault();
          (this.scroll ?? this.step)((e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1));
        }
      }, { passive: false });
    }

    if (this.sceneRef !== globalScene || !this.root?.scene) {
      this.sceneRef = globalScene;
      this.root = globalScene.add.container(0, 0).setName("inline-mod-root").setVisible(false);
      const backdrop = globalScene.add
        .rectangle(0, 0, globalScene.scaledCanvas.width, globalScene.scaledCanvas.height, 0x000000, 0.001)
        .setOrigin(0)
        .setInteractive();
      backdrop.on(
        "pointerdown",
        (_p: Phaser.Input.Pointer, _lx: number, _ly: number, event: Phaser.Types.Input.EventData) => {
          event?.stopPropagation();
          this.close(false);
        },
      );
      this.panel = globalScene.add.container(0, 0).setName("inline-mod-panel");
      this.root.add([backdrop, this.panel]);
      globalScene.uiContainer.add(this.root);
    }

    globalScene.uiContainer.bringToTop(this.root);
    return this.root;
  }

  public close(commit = false): void {
    if (!this.openState) {
      return;
    }
    const apply = this.commitFn;
    const value = this.activeInput?.text.trim() ?? "";
    this.openState = false;
    this.commitFn = null;
    this.step = null;
    this.scroll = null;
    this.activeInput?.setBlur();
    this.activeInput = null;
    this.panel?.removeAll(true);
    this.root?.setVisible(false);
    if (commit) {
      apply?.(value);
    }
  }

  public processInput(button: Button): boolean {
    if (!this.isOpen()) {
      return false;
    }
    switch (button) {
      case Button.CANCEL:
        this.close(false);
        break;
      case Button.ACTION:
      case Button.SUBMIT:
        this.close(true);
        break;
      case Button.LEFT:
      case Button.DOWN:
        this.step?.(-1);
        break;
      case Button.RIGHT:
      case Button.UP:
        this.step?.(1);
        break;
    }
    return true;
  }

  private begin(pos: InlinePoint, width: number, anchor: number, reverse = false): void {
    const height = FIELD_HEIGHT;
    this.close(false);
    const root = this.ensureRoot();
    this.openState = true;
    root.setVisible(true);
    const { width: w, height: h } = globalScene.scaledCanvas;
    this.panel!.setPosition(
      Phaser.Math.Clamp(Math.round(pos.x - anchor), SCREEN_PADDING, w - width - SCREEN_PADDING),
      Phaser.Math.Clamp(Math.round(pos.y - FIELD_HEIGHT / 2), SCREEN_PADDING, h - height - SCREEN_PADDING),
    );
    const bg = addWindow(0, 0, width, height, false, false, 0, 0, WindowVariant.XTHIN);
    bindModTap(bg, () => {}, new Phaser.Geom.Rectangle(0, 0, width, height));
    this.panel!.add(bg);
    const controls = reverse ? 0 : width - CONTROL_WIDTH * 2;
    this.button(controls, CONTROL_WIDTH, "OK", () => this.close(true), TextStyle.SUMMARY_GREEN);
    this.button(controls + CONTROL_WIDTH, CONTROL_WIDTH, "X", () => this.close(false), TextStyle.SUMMARY_PINK);
  }

  private button(x: number, width: number, label: string, select: () => void, style = TextStyle.SUMMARY_BLUE) {
    const hit = globalScene.add.rectangle(x, 0, width, FIELD_HEIGHT, 0xffffff, 0.001).setOrigin(0);
    const text = addTextObject(x + width / 2, FIELD_HEIGHT / 2, label, style).setOrigin(0.5);
    if (text.displayWidth > width - FIELD_GAP) {
      text.displayWidth = width - FIELD_GAP;
    }
    let pressed: Phaser.Input.Pointer | undefined;
    bindModTap(hit, (_pos, pointer) => {
      pressed = pointer;
    });
    hit.on("pointerout", () => {
      pressed = undefined;
    });
    hit.on("pointerup", (pointer: Phaser.Input.Pointer) => {
      if (pressed !== pointer) {
        return;
      }
      pressed = undefined;
      globalScene.ui.playSelect();
      select();
    });
    this.panel!.add([hit, text]);
    return text;
  }

  private field(x: number, width: number, title: string, value: string, length: number, numeric = false) {
    const input = addTextInputObject(x + 3, 1, (width - 5) * 6, (FIELD_HEIGHT - 2) * 6, TextStyle.WINDOW, {
      type: "text",
      maxLength: length,
    }).setOrigin(0);
    this.panel!.add(input);
    this.activeInput = input;
    input.text = value;
    const node = input.node as HTMLInputElement;
    node.setAttribute("aria-label", title);
    node.autocomplete = "off";
    node.spellcheck = false;
    node.inputMode = numeric ? "numeric" : "text";
    node.enterKeyHint = "done";
    node.style.background = "transparent";
    node.style.color = getTextColor(TextStyle.WINDOW, false);
    node.style.textAlign = "center";
    node.style.padding = "0";
    input.setFocus();
    node.select();
    return input;
  }

  public openNumber(config: InlineNumberConfig): void {
    const min = config.min ?? 0;
    const max = config.max ?? MAX_SAFE_COUNT;
    const clamp = (n: number) => Phaser.Math.Clamp(Math.round(n), min, max);
    const steps: InlineStepChip[] = config.steps ?? [
      { label: "-10", delta: -10 },
      { label: "-1", delta: -1 },
      { label: "+1", delta: 1 },
      { label: "+10", delta: 10 },
    ];
    const sizes = steps.map(s => Math.max(CONTROL_WIDTH, s.label.length * 5 + 6));
    const inputWidth = Math.max(NUMBER_WIDTH, String(max).length * 5 + 8);
    const width = inputWidth + sizes.reduce((a, b) => a + b, 0) + CONTROL_WIDTH * 2;
    const reverse = config.pos.x > globalScene.scaledCanvas.width / 2;
    const x = reverse ? width - inputWidth : 0;
    this.begin(config.pos, width, x + inputWidth / 2, reverse);
    const input = this.field(x, inputWidth, config.title, String(config.value), 17, min >= 0);
    let pending: InlineStepChip | undefined;
    const read = () => {
      const raw = input.text.trim();
      return /^-?\d+$/.test(raw) ? clamp(Number(raw)) : config.value;
    };
    input.on("textchange", () => {
      pending = undefined;
    });
    this.step = delta => {
      input.text = String(clamp(read() + delta));
      pending = undefined;
    };
    let left = reverse ? CONTROL_WIDTH * 2 : inputWidth;
    steps.forEach((step, i) => {
      this.button(left, sizes[i], step.label, () => {
        if (step.action) {
          input.text = step.label;
          pending = step;
        } else {
          input.text = String(clamp(step.setValue ?? read() + (step.delta ?? 0)));
          pending = undefined;
        }
      });
      left += sizes[i];
    });
    this.commitFn = value => {
      if (pending?.action) {
        const result = pending.action();
        if (result !== undefined) {
          config.onChange(clamp(result));
        }
      } else if (/^-?\d+$/.test(value)) {
        const next = clamp(Number(value));
        if (next !== config.value) {
          config.onChange(next);
        }
      }
    };
  }

  public openText(config: InlineTextConfig): void {
    const width = NAME_WIDTH + CONTROL_WIDTH * 2 + (config.onReset ? 24 : 0);
    this.begin(config.pos, width, NAME_WIDTH / 2);
    const input = this.field(0, NAME_WIDTH, config.title, config.value, config.maxLength ?? 18);
    if (config.onReset) {
      this.button(NAME_WIDTH, 24, "CLR", () => {
        input.text = "";
        input.setFocus();
      });
    }
    this.commitFn = value => {
      if (!value && config.onReset) {
        config.onReset();
      } else if (value !== config.value) {
        config.onChange(value);
      }
    };
  }

  public openItemSearch(
    pos: InlinePoint,
    current: ModifierType,
    options: ModifierType[],
    select: (type: ModifierType) => void,
  ): void {
    const width = ITEM_SEARCH_WIDTH;
    const inputWidth = width - CONTROL_WIDTH * 2;
    const height = ITEM_ROWS * ITEM_ROW_HEIGHT;
    this.begin(pos, width, inputWidth / 2);
    const panel = this.panel!;
    const screenHeight = globalScene.scaledCanvas.height;
    const above = pos.y > screenHeight / 2;
    const listHeight = height + FIELD_GAP * 2;
    const top = above ? -listHeight : FIELD_HEIGHT;
    panel.y = Phaser.Math.Clamp(
      panel.y,
      SCREEN_PADDING + (above ? listHeight : 0),
      screenHeight - SCREEN_PADDING - FIELD_HEIGHT - (above ? 0 : listHeight),
    );
    const input = this.field(0, inputWidth, current.name, "", 64);
    (input.node as HTMLInputElement).placeholder = current.name;
    const y = top + FIELD_GAP;
    panel.add(addWindow(0, top, width, listHeight, false, false, 0, 0, WindowVariant.XTHIN));
    const rows = Array.from({ length: ITEM_ROWS }, (_, row) => {
      const center = y + (row + 0.5) * ITEM_ROW_HEIGHT;
      const icon = globalScene.add.image(18, center, "items", current.iconImage);
      const name = addTextObject(27, center, "", TextStyle.WINDOW, { fontSize: "72px" }).setOrigin(0, 0.5);
      panel.add([icon, name]);
      return { icon, name };
    });
    const cursor = globalScene.add.image(6, 0, "cursor");
    const thumb = globalScene.add.rectangle(width - 5, y, 2, height, 0xffffff, 0.7).setOrigin(0);
    const hit = globalScene.add.rectangle(0, y, width, height, 0xffffff, 0.001).setOrigin(0).setInteractive();
    panel.add([cursor, thumb, hit]);

    const choices = options
      .map(type => {
        const name = type.name;
        return { type, name, key: name.toLowerCase() };
      })
      .sort((a, b) => b.type.tier - a.type.tier || a.name.localeCompare(b.name));
    let matches = choices;
    let first = 0;
    let index = -1;
    const render = () => {
      rows.forEach(({ icon, name }, row) => {
        const match = matches[first + row];
        icon.setVisible(!!match);
        name.setText(match?.name ?? (row === 0 ? "—" : "")).clearTint().setScale(1 / 6);
        if (match) {
          icon.setFrame(match.type.iconImage).setDisplaySize(13, 13);
          if (match.type.tier) {
            name.setTint(getModifierTierTextTint(match.type.tier));
          }
          if (name.displayWidth > width - 36) {
            name.displayWidth = width - 36;
          }
        }
      });
      cursor.setVisible(index >= 0).setY(y + (index - first + 0.5) * ITEM_ROW_HEIGHT);
      thumb.setVisible(matches.length > ITEM_ROWS);
      if (thumb.visible) {
        thumb.displayHeight = Math.max(4, height * ITEM_ROWS / matches.length);
        thumb.y = y + (height - thumb.displayHeight) * first / (matches.length - ITEM_ROWS);
      }
    };
    input.on("textchange", () => {
      const query = input.text.trim().toLowerCase();
      matches = choices.filter(item => item.key.includes(query));
      first = 0;
      index = query && matches.length ? 0 : -1;
      render();
    });
    this.step = delta => {
      if (matches.length) {
        index = Phaser.Math.Clamp(index - delta, 0, matches.length - 1);
        first = Phaser.Math.Clamp(first, index - ITEM_ROWS + 1, index);
        render();
      }
    };
    this.scroll = delta => {
      const next = Phaser.Math.Clamp(first - delta, 0, Math.max(0, matches.length - ITEM_ROWS));
      if (next !== first) {
        index = next + Math.max(0, index - first);
        first = next;
        render();
      }
    };
    let downY: number | undefined;
    let dragged = false;
    hit.on(
      "pointerdown",
      (_pointer: Phaser.Input.Pointer, _x: number, localY: number, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation();
        downY = localY;
        dragged = false;
      },
    );
    hit.on("pointermove", (pointer: Phaser.Input.Pointer, _x: number, localY: number) => {
      if (downY === undefined || !pointer.isDown) {
        return;
      }
      const delta = Math.trunc((localY - downY) / ITEM_ROW_HEIGHT);
      if (delta) {
        dragged = true;
        downY += delta * ITEM_ROW_HEIGHT;
        this.scroll?.(delta);
      }
    });
    hit.on("pointerout", () => {
      downY = undefined;
    });
    hit.on("pointerup", (_pointer: Phaser.Input.Pointer, _x: number, localY: number) => {
      if (downY !== undefined && !dragged) {
        const tapped = first + Math.floor(localY / ITEM_ROW_HEIGHT);
        if (matches[tapped]) {
          index = tapped;
          globalScene.ui.playSelect();
          this.close(true);
        }
      }
      downY = undefined;
    });
    this.commitFn = () => {
      if (matches[index]) {
        select(matches[index].type);
      }
    };
    render();
  }

  public openMenu(config: InlineMenuConfig): void {
    if (!config.items.length) {
      return;
    }
    const label = (item: InlineMenuItem) => typeof item.label === "function" ? item.label() : item.label;
    const detail = (item: InlineMenuItem) =>
      typeof item.rightText === "function" ? item.rightText() : item.rightText;
    const searchable = config.searchable ?? config.items.length > 8;
    const width = Math.max(config.width ?? 0, searchable ? 210 : 180);
    const arrow = CONTROL_WIDTH;
    const queryWidth = searchable ? 58 : 0;
    const valueWidth = width - arrow * 4 - queryWidth;
    this.begin(config.pos, width, arrow + queryWidth + valueWidth / 2);
    let items = config.items;
    let index = Math.max(0, items.findIndex(item => detail(item) === "*"));
    const select = () => this.close(true);
    const valueText = this.button(arrow + queryWidth, valueWidth, "", select, TextStyle.WINDOW);
    const render = () => {
      const item = items[index];
      const suffix = item && detail(item);
      const style = item && (typeof item.style === "function" ? item.style() : item.style);
      valueText.setText(item ? [label(item), suffix].filter(Boolean).join(" ") : "—")
        .setColor(getTextColor(style ?? TextStyle.WINDOW, false))
        .setShadowColor(getTextColor(style ?? TextStyle.WINDOW, true))
        .setScale(1 / 6);
      if (valueText.displayWidth > valueWidth - FIELD_GAP) {
        valueText.displayWidth = valueWidth - FIELD_GAP;
      }
    };
    const cycle = (delta: number) => {
      if (items.length) {
        index = Phaser.Math.Wrap(index + delta, 0, items.length);
        render();
      }
    };
    this.step = cycle;
    this.button(0, arrow, "<", () => cycle(-1));
    this.button(width - arrow * 3, arrow, ">", () => cycle(1));
    if (searchable) {
      const input = this.field(arrow, queryWidth, config.title ?? "", "", 40);
      (input.node as HTMLInputElement).placeholder = "…";
      input.on("textchange", () => {
        const query = input.text.trim().toLowerCase();
        items = query
          ? config.items.filter(item => (item.searchKey ?? label(item)).toLowerCase().includes(query))
          : config.items;
        index = Math.max(0, items.findIndex(item => label(item).toLowerCase() === query));
        render();
      });
    }
    this.commitFn = () => items[index]?.onSelect(config.pos);
    render();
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

export function openPokemonNameEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  const rename = (value: string) => {
    pokemon.nickname = value ? btoa(unescape(encodeURIComponent(value))) : undefined;
    pokemon.updateInfo(true);
    onUpdated?.();
  };
  inlineMod.openText({
    pos,
    title: pokemon.getNameToRender({ useIllusion: false }),
    value: pokemon.getNameToRender({ useIllusion: false }),
    maxLength: 18,
    onReset: () => {
      rename("");
      return pokemon.getNameToRender({ useIllusion: false });
    },
    onChange: rename,
  });
}

export function openPokemonExpEditor(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {
  const rate = pokemon.species.growthRate;
  const atLevel = (level: number) => getLevelTotalExp(level, rate);
  const floor = atLevel(pokemon.level);
  const next = atLevel(Math.min(MAX_LEVEL, pokemon.level + 1));
  inlineMod.openNumber({
    pos,
    title: i18next.t("pokemonSummary:expPoints"),
    value: pokemon.exp,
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
  });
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

export function openBiomePicker(pos: InlinePoint, onUpdated?: () => void): void {
  if (loadingDestination || !canEditBattle()) {
    globalScene.ui.playError();
    return;
  }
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
  if (loadingDestination || !canEditBattle()) {
    globalScene.ui.playError();
    return;
  }
  const { gameMode } = globalScene;
  const max = gameMode.isEndless ? ENDLESS_LAST_WAVE : gameMode.isDaily ? DAILY_LAST_WAVE : CLASSIC_LAST_WAVE;
  inlineMod.openNumber({
    pos,
    title: "Wave",
    value: globalScene.currentBattle.waveIndex,
    min: 1,
    max,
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
    onChange: waveIndex => {
      const endBiome =
        (gameMode.isClassic && waveIndex > CLASSIC_LAST_WAVE - 10)
        || (gameMode.isDaily && gameMode.isWaveFinal(waveIndex))
        || (gameMode.hasShortBiomes && waveIndex % 50 === 0);
      jumpToBattle(waveIndex, endBiome ? BiomeId.END : globalScene.arena.biomeId, onUpdated);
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
      if (globalScene.ui.mode === UiMode.MODIFIER_SELECT) {
        globalScene.ui.getHandler<ModifierSelectUiHandler>().updateCostText();
      }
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
          return undefined;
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
): void {
  inlineMod.openMenu({
    pos,
    title: "IVs",
    searchable: false,
    width: 142,
    items: [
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
        onSelect: () =>
          openPokemonIvEditor(pokemon, stat, pos, onUpdated),
      })),
    ],
  });
}

export function openMovePicker(
  pokemon: Pokemon,
  slotIndex: number,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const moveset = globalScene.ui.mode === UiMode.FIGHT ? pokemon.getMoveset() : pokemon.moveset;
  const validMoves = allMoves.filter(m => m && m.id !== MoveId.NONE && m.name && !m.name.endsWith(" (N)"));
  const items: InlineMenuItem[] = [];
  if (slotIndex < moveset.length && moveset.length > 1) {
    items.push({
      label: "(Empty Slot)",
      style: TextStyle.SUMMARY_PINK,
      onSelect: () => {
        moveset.splice(slotIndex, 1);
        onUpdated?.();
      },
    });
  }
  for (const move of validMoves) {
    items.push({
      label: move.name,
      rightText: moveset[slotIndex]?.moveId === move.id ? "*" : `${move.pp}PP`,
      searchKey: `${move.name} ${PokemonType[move.type] ?? ""}`,
      style: () =>
        moveset[slotIndex]?.moveId === move.id ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW,
      onSelect: () => {
        if (moveset[slotIndex]?.moveId === move.id) {
          return;
        }
        const prevPpUp = moveset[slotIndex]?.ppUp ?? 0;
        const pm = new PokemonMove(move.id, 0, prevPpUp);
        if (slotIndex < moveset.length) {
          moveset[slotIndex] = pm;
        } else {
          moveset.push(pm);
        }
        pokemon.loadAssets(false);
        onUpdated?.();
      },
    });
  }
  inlineMod.openMenu({
    pos,
    title: `Slot ${slotIndex + 1} Move`,
    searchable: true,
    width: 164,
    items,
  });
}

export function openMovePpEditor(
  pokemon: Pokemon,
  slotIndex: number,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const moveset = globalScene.ui.mode === UiMode.FIGHT ? pokemon.getMoveset() : pokemon.moveset;
  const move = moveset[slotIndex];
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
): void {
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
      onSelect: () => {
        const m = pokemon.moveset[i];
        if (!m) {
          openMovePicker(pokemon, i, pos, onUpdated);
          return;
        }
        inlineMod.openMenu({
          pos,
          title: m.getName(),
          searchable: false,
          width: 150,
          items: [
            {
              label: "Change Move...",
              onSelect: () => openMovePicker(pokemon, i, pos, onUpdated),
            },
            {
              label: "Edit PP / Max PP...",
              rightText: () => `${m.getMovePp() - m.ppUsed}/${m.getMovePp()}`,
              onSelect: () => openMovePpEditor(pokemon, i, pos, onUpdated),
            },
            {
              label: "Cycle PP Ups",
              rightText: () => `+${m.ppUp}`,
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
    items,
  });
}

export function openPokemonStageEditor(
  pokemon: Pokemon,
  stat: BattleStat,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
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
    onChange: val => {
      pokemon.setStatStage(stat, val);
      pokemon.updateInfo(true);
      onUpdated?.();
    },
  });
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
    width: 146,
    items: [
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
        onSelect: () => openPokemonStageEditor(pokemon, stat, pos, onUpdated),
      })),
    ],
  });
}

export function openPokemonNaturePicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const natures = getEnumValues(Nature);
  inlineMod.openMenu({
    pos,
    title: "Nature",
    searchable: true,
    width: 164,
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
      },
    })),
  });
}

export function openPokemonAbilityPicker(
  pokemon: Pokemon,
  passive: boolean,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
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

  inlineMod.openMenu({
    pos,
    title: passive ? "Passive Ability" : "Ability",
    searchable: true,
    width: 164,
    items,
  });
}

export function openPokemonTeraMenu(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const unlockTera = () => {
    if (globalScene.gameData && !Object.hasOwn(globalScene.gameData.achvUnlocks, achvs.TERASTALLIZE.id)) {
      globalScene.gameData.achvUnlocks[achvs.TERASTALLIZE.id] = Date.now();
    }
  };
  inlineMod.openMenu({
    pos,
    title: "Tera",
    searchable: true,
    width: 148,
    items: [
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
    ],
  });
}

export function openPokemonPokeballPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const balls = getEnumValues(PokeballType);
  inlineMod.openMenu({
    pos,
    title: "Pokeball",
    searchable: false,
    width: 138,
    items: balls.map(pb => ({
      label: getPokeballName(pb),
      rightText: () => (pokemon.pokeball === pb ? "*" : ""),
      style: () => (pokemon.pokeball === pb ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => {
        pokemon.pokeball = pb;
        onUpdated?.();
      },
    })),
  });
}

export function openPokemonSpeciesPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
): void {
  const allSpecies = speciesDataRegistry.getAllSpecies();
  inlineMod.openMenu({
    pos,
    title: "Species",
    searchable: true,
    width: 164,
    items: allSpecies.map(sp => ({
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
    })),
  });
}

export function openPokemonFormPicker(
  pokemon: Pokemon,
  pos: InlinePoint,
  onUpdated?: () => void,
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
          pokemon.hp = Math.min(pokemon.getMaxHp(), pokemon.hp);
          pokemon.setScale(pokemon.getSpriteScale());
          await refreshPokemonVisuals(pokemon, onUpdated);
          globalScene.updateFieldScale?.();
        },
      };
    }),
  });
}

export function openPokemonQuickMod(pokemon: Pokemon, pos: InlinePoint, onUpdated?: () => void): void {

  const items: InlineMenuItem[] = [
    {
      label: "Shiny",
      rightText: () => describeShinyState(pokemon.shiny, pokemon.variant),
      style: () => (pokemon.shiny ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
      onSelect: () => cyclePokemonShiny(pokemon, false, onUpdated),
    },
  ];

  if (pokemon.isFusion()) {
    items.push({
      label: "Fusion Shiny",
      rightText: () => describeShinyState(pokemon.fusionShiny, pokemon.fusionVariant),
      style: () => (pokemon.fusionShiny ? TextStyle.SUMMARY_GOLD : TextStyle.WINDOW),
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
      onSelect: () => cyclePokemonStatus(pokemon, onUpdated),
    },
    {
      label: "Moves & PP",
      rightText: () => `${pokemon.moveset.length}/4 >`,
      onSelect: () => openPokemonMovesMenu(pokemon, pos, onUpdated),
    },
    {
      label: "IVs",
      rightText: () => `${pokemon.ivs.reduce((a, b) => a + b, 0)}/186 >`,
      onSelect: () => openPokemonIvsMenu(pokemon, pos, onUpdated),
    },
    {
      label: "Stat Stages",
      rightText: ">",
      onSelect: () => openPokemonStagesMenu(pokemon, pos, onUpdated),
    },
    {
      label: "Ability",
      rightText: () => pokemon.getAbility(true).name,
      onSelect: () => openPokemonAbilityPicker(pokemon, false, pos, onUpdated),
    },
    {
      label: "Passive",
      rightText: () => (pokemon.hasPassive() ? pokemon.getPassiveAbility().name : "OFF"),
      onSelect: () => openPokemonAbilityPicker(pokemon, true, pos, onUpdated),
    },
    {
      label: "Nature",
      rightText: () => getNatureName(pokemon.getNature(), false, true, true),
      onSelect: () => openPokemonNaturePicker(pokemon, pos, onUpdated),
    },
    {
      label: "Tera",
      rightText: () =>
        `${toTitleCase(i18next.t(getPokemonTypeLocaleKey(pokemon.getTeraType())))}${pokemon.isTerastallized ? "*" : ""}`,
      onSelect: () => openPokemonTeraMenu(pokemon, pos, onUpdated),
    },
    {
      label: "Gender",
      rightText: () => Gender[pokemon.gender] ?? "NONE",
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
      onSelect: () => openPokemonFormPicker(pokemon, pos, onUpdated),
    });
  }

  items.push({
    label: "Species",
    rightText: () => pokemon.species.name,
    onSelect: () => openPokemonSpeciesPicker(pokemon, pos, onUpdated),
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
