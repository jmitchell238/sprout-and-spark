import boardJson from '../../data/board.json';
import coinsJson from '../../data/coins.json';
import creaturesJson from '../../data/creatures.json';
import eggsJson from '../../data/eggs.json';
import elementsJson from '../../data/elements.json';
import fightsJson from '../../data/fights.json';
import fightCurveJson from '../../data/fightcurve.json';
import hatchJson from '../../data/hatch.json';
import journalJson from '../../data/journal.json';
import mixesJson from '../../data/mixes.json';
import requestsJson from '../../data/requests.json';
import secretJson from '../../data/secret.json';
import shopJson from '../../data/shop.json';
import worldsJson from '../../data/worlds.json';
import {
  BoardFileSchema,
  CoinsFileSchema,
  CreaturesFileSchema,
  EggsFileSchema,
  ElementsFileSchema,
  FightsFileSchema,
  FightCurveFileSchema,
  HatchFileSchema,
  JournalFileSchema,
  MixesFileSchema,
  RequestsFileSchema,
  SecretFileSchema,
  ShopFileSchema,
  WorldsFileSchema,
  type GameData,
} from './schema';
import { crossCheck } from './validators';
import { buildView } from './worlds';

/**
 * Read every data/*.json, check the shapes, check the files agree with each other. Throws with all problems. The result
 * is world 1's view; `worldView` gives any other.
 */
export function loadGameData(): GameData {
  const data = buildView(
    {
      worlds: WorldsFileSchema.parse(worldsJson).worlds,
      full: {
        elements: ElementsFileSchema.parse(elementsJson),
        creatures: CreaturesFileSchema.parse(creaturesJson),
        mixes: MixesFileSchema.parse(mixesJson),
        eggs: EggsFileSchema.parse(eggsJson),
        fights: FightsFileSchema.parse(fightsJson),
        secret: SecretFileSchema.parse(secretJson),
        board: BoardFileSchema.parse(boardJson),
      },
      curve: FightCurveFileSchema.parse(fightCurveJson),
      hatch: HatchFileSchema.parse(hatchJson),
      coins: CoinsFileSchema.parse(coinsJson),
      shop: ShopFileSchema.parse(shopJson),
      journal: JournalFileSchema.parse(journalJson),
      requests: RequestsFileSchema.parse(requestsJson),
    },
    1,
  );
  const problems = crossCheck(data);
  if (problems.length > 0) throw new Error(`Game data is inconsistent:\n- ${problems.join('\n- ')}`);
  return data;
}
