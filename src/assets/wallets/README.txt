Wallet logos for the Connect wallet sheet (src/components/app/wallet/host.tsx)

Each file is the icon the wallet's own Solana wallet adapter package ships, decoded byte for byte from the
`icon` data URI in the package's lib/esm/adapter.js. Nothing was redrawn, traced or edited.

phantom.svg   SVG, 108x108 viewBox, 1108 bytes
              npm @solana/wallet-adapter-phantom 0.9.30
              https://www.npmjs.com/package/@solana/wallet-adapter-phantom

solflare.svg  SVG, 50x50 viewBox, 1021 bytes
              npm @solana/wallet-adapter-solflare 0.6.34
              https://www.npmjs.com/package/@solana/wallet-adapter-solflare

backpack.png  PNG, 128x128, 1882 bytes
              npm @solana/wallet-adapter-backpack 0.1.14 (the latest version; npm marks the package deprecated,
              the icon is the one it last shipped)
              https://www.npmjs.com/package/@solana/wallet-adapter-backpack

The Phantom, Solflare and Backpack names and marks belong to their owners. Lowtide shows them only to name each
wallet in the list of wallets a person can connect.

The app imports these as URLs (`?url&no-inline`), so they are served as files from Lowtide's own origin and are not
inlined into the JavaScript.
