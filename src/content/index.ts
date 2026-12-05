import type { Card, Config, Content, Ending, Fact, Moment, Text } from '../sim/types'
import config from './config.json'
import decisions from './decisions.json'
import events from './events.json'
import endings from './endings.json'
import moments from './moments.json'
import generated from './cards.generated.json'

/** All game content, assembled from the editable JSON tables in this folder. */
export const content: Content = {
  config: config as unknown as Config,
  decisions: [...(decisions as unknown as Card[]), ...(generated as unknown as Card[])],
  events: events as unknown as Card[],
  tickers: moments.tickers as Text[],
  moments: moments.moments as unknown as Moment[],
  endings: endings.endings as unknown as Ending[],
  facts: endings.facts as Fact[],
}
