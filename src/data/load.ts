import boardJson from '../../data/board.json';
import coinsJson from '../../data/coins.json';
import creaturesJson from '../../data/creatures.json';
import eggsJson from '../../data/eggs.json';
import elementsJson from '../../data/elements.json';
import fightsJson from '../../data/fights.json';
import journalJson from '../../data/journal.json';
import mixesJson from '../../data/mixes.json';
import requestsJson from '../../data/requests.json';
import secretJson from '../../data/secret.json';
import shopJson from '../../data/shop.json';
import {
  BoardFileSchema,
  CoinsFileSchema,
  CreaturesFileSchema,
  EggsFileSchema,
  ElementsFileSchema,
  FightsFileSchema,
  JournalFileSchema,
  MixesFileSchema,
  RequestsFileSchema,
  SecretFileSchema,
  ShopFileSchema,
  type GameData,
} from './schema';
import { crossCheck } from './validators';

/** Read every data/*.json, check the shapes, check the files agree with each other. Throws with all problems. */
export function loadGameData(): GameData {
  const data: GameData = {
    elements: ElementsFileSchema.parse(elementsJson),
    creatures: CreaturesFileSchema.parse(creaturesJson),
    mixes: MixesFileSchema.parse(mixesJson),
    eggs: EggsFileSchema.parse(eggsJson),
    board: BoardFileSchema.parse(boardJson),
    fights: FightsFileSchema.parse(fightsJson),
    coins: CoinsFileSchema.parse(coinsJson),
    shop: ShopFileSchema.parse(shopJson),
    secret: SecretFileSchema.parse(secretJson),
    journal: JournalFileSchema.parse(journalJson),
    requests: RequestsFileSchema.parse(requestsJson),
  };
  const problems = crossCheck(data);
  if (problems.length > 0) throw new Error(`Game data is inconsistent:\n- ${problems.join('\n- ')}`);
  return data;
}
