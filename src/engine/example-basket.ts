/**
 * The labelled example basket behind "Try an example basket" on the landing page: six real tokens, from liquid to
 * illiquid, with fixed example amounts (chosen once from a target USD value per token; they are not anybody's
 * wallet). Every number in its report is read live like any wallet: prices from CoinGecko, quotes from Jupiter.
 * The same mints and amounts are recorded by scripts/fixtures/record-example-basket.mjs (a unit test keeps them equal).
 */
export const EXAMPLE_LABEL = 'Example basket, live prices and quotes';

export const EXAMPLE_BASKET: readonly { symbol: string; mint: string; raw: string }[] = [
  { symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112', raw: '2800000000' },
  { symbol: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', raw: '1300000000' },
  { symbol: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', raw: '12000000000000' },
  { symbol: 'DELIA', mint: '3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6', raw: '13000000000000' },
  { symbol: 'INFINITE', mint: 'daKZvBEvEvtnX5nhHjoNiuSTWQu5EFWBEJDPkZnm7or', raw: '6900000000000' },
  { symbol: 'TED', mint: 'AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z', raw: '2800000000000' },
];
