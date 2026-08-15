/** Package-owned invariant companion for @deepseek-ai/dsh-vision-toolkit. */

import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-vision-toolkit'

/** Cordis companion plugin name. */
export const name = 'vision-toolkit-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/** The plugin writes ordinary sourced messages and tool results; session owns their structural validation. */
const install: InvariantInstaller = () => {}

/** Register this package's invariant companion. */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
