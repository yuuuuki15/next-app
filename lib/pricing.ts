/** Tarifs publics en USD par million de tokens (entrée, sortie), pour estimer le coût affiché. */
export const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};

export function priceFor(model: string | undefined) {
  if (!model) return undefined;
  const key = Object.keys(PRICES).find((k) => model.startsWith(k));
  return key ? PRICES[key] : undefined;
}

export function estimateCost(model: string | undefined, inputTokens?: number, outputTokens?: number) {
  const price = priceFor(model);
  if (!price || inputTokens === undefined) return null;
  return (inputTokens * price[0] + (outputTokens ?? 0) * price[1]) / 1e6;
}
