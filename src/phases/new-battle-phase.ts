import { globalScene } from "#app/global-scene";
import type { BiomeId } from "#enums/biome-id";
import { BattlePhase } from "#phases/battle-phase";

interface BattleDestination {
  waveIndex: number;
  biome: BiomeId;
}

export class NewBattlePhase extends BattlePhase {
  public readonly phaseName = "NewBattlePhase";
  private readonly destination: BattleDestination | undefined;

  constructor(destination?: BattleDestination) {
    super();
    this.destination = destination;
  }

  start() {
    super.start();

    globalScene.phaseManager.removeAllPhasesOfType("NewBattlePhase");

    if (this.destination) {
      globalScene.turnCommandManager.resetTurnOrder();
      globalScene.arena.removeAllTags();
      const enemies = globalScene.getEnemyParty().filter(enemy => enemy.scene);
      if (enemies.length) {
        globalScene.clearEnemyHeldItemModifiers();
        for (const enemy of enemies) {
          enemy.destroy();
        }
      }

      const visuals = globalScene.currentBattle.mysteryEncounter?.introVisuals;
      if (visuals) {
        globalScene.field.remove(visuals, true);
      }
      globalScene.currentBattle.trainer?.destroy();
      globalScene.newArena(this.destination.biome);
      globalScene.arenaEnemy.setX(globalScene.arenaNextEnemy.x).setAlpha(1);
      globalScene.setFieldScale(1);
    }

    globalScene.newBattle(undefined, this.destination?.waveIndex);

    this.end();
  }
}
