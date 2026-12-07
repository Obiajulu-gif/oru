# Task 0 spike findings (7 Dec 2026)

Result: a browser fiber-js node opened an oUSD channel to the agency fnn through the Cloudflare tunnel and paid an agency invoice. Invoice status `Paid` in about 1 second.

## Setup that worked
- Agency node: fnn `v0.11.0-rc2` in WSL (`scripts/node/setup-agency-node.sh`, `run-agency-node.sh`). RPC `127.0.0.1:8227` only. P2P TCP `8228`, websocket `8229`.
- Tunnel: `cloudflared tunnel --url http://localhost:8229` (quick tunnel). Browser peer address: `/dns4/<host>.trycloudflare.com/tcp/443/wss/p2p/<agency peer id>`. Host changes on every tunnel restart.
- Browser: `@nervosnetwork/fiber-js@0.11.0-rc2` + `yaml`. Page needs COOP `same-origin` + COEP `require-corp` (`self.crossOriginIsolated === true`). Config from `getDefaultConfig("testnet", "https://testnet.ckbapp.dev/")`, then: `fiber.listening_addr=/ip4/127.0.0.1/tcp/8228`, `fiber.bootnode_addrs=[]`, `announce_listening_addr=false`, append oUSD to `ckb.udt_whitelist`.
- `start(config, fiberKey32, ckbKey32, undefined, "info", dbPrefix)`; then `connectPeer({address})`, `openChannel({pubkey, funding_amount, public:false, funding_udt_type_script})`.

## Asset
- oUSD: testnet xUDT, 2 decimals (1 unit = 1 cent). Type script `code_hash 0x25c29dc3…75bb`, `hash_type type`, `args 0xdff7d379…87a8` (issuer lock hash). Cell dep `0xbf6fb538…7f5f:0` code.
- Must be in `udt_whitelist` on BOTH sides, or the channel is refused. Agency `auto_accept_amount: 1000` (10.00 oUSD minimum).
- Minted with `scripts/node/mint-ousd.mjs` from a separate issuer key, because fnn encrypts its own `ckb/key` with `FIBER_SECRET_KEY_PASSWORD`.

## Numbers seen
- Channel open to `ChannelReady`: about 1–2 minutes (one on-chain confirmation).
- Amount fields are hex strings in base units (`0x64` = 1.00 oUSD).
- Invoice: `new_invoice` with `currency "Fibt"`, `udt_type_script`, `payment_preimage` (`scripts/node/new-invoice.sh`). Invoice string prefix `fibt1`.
- `tlc_fee_proportional_millionths` default `0x3e8` (0.1%) on both nodes.

## Still to prove (Tasks 5/6)
- Second leg: agency opens a channel to a worker browser node and pays the worker invoice (Path 2).
- Re-paying the same invoice after a crash is rejected by Fiber (deferred T4 finding).
- Hosted LSP for an offline worker.
