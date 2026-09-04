"use client";

import { useState } from "react";
import { TransactionStatus } from "genlayer-js/types";
import { getWalletClient, getReadClient, CONTRACT_ADDRESS } from "@/lib/genlayer-browser-client";
import { useWallet } from "@/lib/useWallet";

type FormState = "idle" | "loading" | "success" | "error";

function GenLayerMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 2L26 24H2L14 2Z" stroke="#2DD8C5" strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 12L19 22H9L14 12Z" fill="#2DD8C5" />
    </svg>
  );
}

function shortenAddress(addr: string) {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

const inputClass =
  "w-full bg-[#0F1620] border border-[#232C38] rounded-lg px-4 py-2.5 text-sm text-gray-100 placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-[#2DD8C5] focus:border-[#2DD8C5] transition disabled:opacity-40";

const primaryBtn =
  "w-full bg-[#2DD8C5] text-[#06201C] font-medium px-4 py-2.5 rounded-lg hover:bg-[#4FE3D3] disabled:opacity-50 transition";

const secondaryBtn =
  "w-full bg-[#161D26] border border-[#232C38] text-gray-100 font-medium px-4 py-2.5 rounded-lg hover:border-[#2DD8C5] disabled:opacity-50 transition";

export default function Home() {
  const { address, connecting, error: walletError, connect } = useWallet();

  const requireWallet = () => {
    if (!address) throw new Error("Connect your wallet first.");
    return address;
  };

  // --- 1. Create game ---
  const [entryFee, setEntryFee] = useState("100");
  const [createState, setCreateState] = useState<FormState>("idle");
  const [createError, setCreateError] = useState<string | null>(null);
  const [lastGameId, setLastGameId] = useState<string | null>(null);

  const createGame = async () => {
    setCreateState("loading");
    setCreateError(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "create_game",
        args: [Number(entryFee)],
        value: 0n,
      });
      const receipt = await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 100,
        interval: 3000,
      });
      const returned = (receipt as any)?.data ?? receipt;
      const id = typeof returned === "string" ? returned : JSON.stringify(returned);
      setLastGameId(id);
      setCreateState("success");
    } catch (err: any) {
      setCreateError(err.message);
      setCreateState("error");
    }
  };

  // --- 2. Join game ---
  const [joinGameId, setJoinGameId] = useState("");
  const [joinAmount, setJoinAmount] = useState("100");
  const [joinState, setJoinState] = useState<FormState>("idle");
  const [joinError, setJoinError] = useState<string | null>(null);

  const joinGame = async () => {
    setJoinState("loading");
    setJoinError(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "join_game",
        args: [joinGameId],
        value: BigInt(joinAmount || "0"),
      });
      await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 100,
        interval: 3000,
      });
      setJoinState("success");
    } catch (err: any) {
      setJoinError(err.message);
      setJoinState("error");
    }
  };

  // --- 3. Start game (host) ---
  const [startGameId, setStartGameId] = useState("");
  const [werewolfCount, setWerewolfCount] = useState("1");
  const [startState, setStartState] = useState<FormState>("idle");
  const [startError, setStartError] = useState<string | null>(null);

  const startGame = async () => {
    setStartState("loading");
    setStartError(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "start_game",
        args: [startGameId, Number(werewolfCount)],
        value: 0n,
      });
      await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 100,
        interval: 3000,
      });
      setStartState("success");
    } catch (err: any) {
      setStartError(err.message);
      setStartState("error");
    }
  };

  // --- 4. Night action (werewolf only) + resolve night ---
  const [nightGameId, setNightGameId] = useState("");
  const [nightTarget, setNightTarget] = useState("");
  const [nightState, setNightState] = useState<FormState>("idle");
  const [nightError, setNightError] = useState<string | null>(null);

  const submitNightAction = async () => {
    setNightState("loading");
    setNightError(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "submit_night_action",
        args: [nightGameId, nightTarget],
        value: 0n,
      });
      await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 100,
        interval: 3000,
      });
      setNightState("success");
    } catch (err: any) {
      setNightError(err.message);
      setNightState("error");
    }
  };

  const [resolveNightState, setResolveNightState] = useState<FormState>("idle");
  const [resolveNightError, setResolveNightError] = useState<string | null>(null);
  const [nightChapter, setNightChapter] = useState<string | null>(null);

  const resolveNight = async () => {
    setResolveNightState("loading");
    setResolveNightError(null);
    setNightChapter(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "resolve_night",
        args: [nightGameId],
        value: 0n,
      });
      const receipt = await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 150,
        interval: 4000,
      });
      const returned = (receipt as any)?.data ?? receipt;
      setNightChapter(typeof returned === "string" ? returned : JSON.stringify(returned));
      setResolveNightState("success");
    } catch (err: any) {
      setResolveNightError(err.message);
      setResolveNightState("error");
    }
  };

  // --- 5. Day vote + resolve day ---
  const [dayGameId, setDayGameId] = useState("");
  const [dayTarget, setDayTarget] = useState("");
  const [dayState, setDayState] = useState<FormState>("idle");
  const [dayError, setDayError] = useState<string | null>(null);

  const submitDayVote = async () => {
    setDayState("loading");
    setDayError(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "submit_day_vote",
        args: [dayGameId, dayTarget],
        value: 0n,
      });
      await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 100,
        interval: 3000,
      });
      setDayState("success");
    } catch (err: any) {
      setDayError(err.message);
      setDayState("error");
    }
  };

  const [resolveDayState, setResolveDayState] = useState<FormState>("idle");
  const [resolveDayError, setResolveDayError] = useState<string | null>(null);
  const [dayChapter, setDayChapter] = useState<string | null>(null);

  const resolveDay = async () => {
    setResolveDayState("loading");
    setResolveDayError(null);
    setDayChapter(null);
    try {
      const acct = requireWallet();
      const client = getWalletClient(acct);
      const txHash = await client.writeContract({
        address: CONTRACT_ADDRESS,
        functionName: "resolve_day",
        args: [dayGameId],
        value: 0n,
      });
      const receipt = await client.waitForTransactionReceipt({
        hash: txHash,
        status: TransactionStatus.FINALIZED,
        retries: 150,
        interval: 4000,
      });
      const returned = (receipt as any)?.data ?? receipt;
      setDayChapter(typeof returned === "string" ? returned : JSON.stringify(returned));
      setResolveDayState("success");
    } catch (err: any) {
      setResolveDayError(err.message);
      setResolveDayState("error");
    }
  };

  // --- 6. View game state ---
  const [viewGameId, setViewGameId] = useState("");
  const [viewState, setViewState] = useState<FormState>("idle");
  const [viewError, setViewError] = useState<string | null>(null);
  const [viewData, setViewData] = useState<any>(null);

  const viewGame = async () => {
    setViewState("loading");
    setViewError(null);
    try {
      const client = getReadClient();
      const game = await client.readContract({
        address: CONTRACT_ADDRESS,
        functionName: "get_game",
        args: [viewGameId],
      });
      const players = await client.readContract({
        address: CONTRACT_ADDRESS,
        functionName: "get_players",
        args: [viewGameId],
      });
      const narrative = await client.readContract({
        address: CONTRACT_ADDRESS,
        functionName: "get_narrative",
        args: [viewGameId],
      });
      setViewData({ game, players, narrative });
      setViewState("success");
    } catch (err: any) {
      setViewError(err.message);
      setViewState("error");
    }
  };

  return (
    <main className="min-h-screen bg-[#0A0E12] text-gray-100">
      <header className="border-b border-[#161D26]">
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center gap-2">
          <GenLayerMark />
          <span className="font-semibold tracking-tight text-gray-100">WerewolfArena</span>
          <span className="ml-auto flex items-center gap-3">
            <span className="text-xs text-gray-500 hidden sm:block">Built on GenLayer</span>
            {address ? (
              <span className="text-xs font-mono bg-[#0F1620] border border-[#232C38] text-[#2DD8C5] rounded-full px-3 py-1.5">
                {shortenAddress(address)}
              </span>
            ) : (
              <button
                onClick={connect}
                disabled={connecting}
                className="text-xs font-medium bg-[#2DD8C5] text-[#06201C] rounded-full px-4 py-1.5 hover:bg-[#4FE3D3] disabled:opacity-50 transition"
              >
                {connecting ? "Connecting..." : "Connect Wallet"}
              </button>
            )}
          </span>
        </div>
        {walletError && (
          <div className="max-w-5xl mx-auto px-6 pb-3 text-xs text-red-400">{walletError}</div>
        )}
      </header>

      <section className="max-w-5xl mx-auto px-6 pt-16 pb-14 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#232C38] bg-[#0F1620] px-3 py-1 text-xs text-gray-400 mb-6">
          <span className="w-1.5 h-1.5 rounded-full bg-[#2DD8C5]" />
          Deployed on GenLayer
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-tight">
          Werewolf, played
          <br />
          <span className="text-[#2DD8C5]">on-chain.</span>
        </h1>
        <p className="mt-5 text-gray-400 max-w-xl mx-auto text-sm sm:text-base">
          Every elimination is decided by deterministic votes, never by AI.
          An AI narrator only writes the story of each death — and GenLayer
          validators independently check that its narration is accurate and
          never leaks a living player&apos;s secret role.
        </p>
        {!address && (
          <button
            onClick={connect}
            disabled={connecting}
            className="mt-7 bg-[#2DD8C5] text-[#06201C] font-medium px-6 py-3 rounded-lg hover:bg-[#4FE3D3] disabled:opacity-50 transition"
          >
            {connecting ? "Connecting..." : "Connect Wallet to start"}
          </button>
        )}
      </section>

      <section className="max-w-2xl mx-auto px-6 pb-24 space-y-6">
        {/* 1. Create game */}
        <div className="bg-[#0F1620] border border-[#1B232E] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs font-mono text-[#2DD8C5] bg-[#0A2E29] rounded px-2 py-0.5">01</span>
            <h2 className="text-base font-semibold text-gray-100">Create a game</h2>
          </div>
          <div className="space-y-3">
            <input className={inputClass} type="number" placeholder="Entry fee (GEN, per player)" disabled={!address}
              value={entryFee} onChange={(e) => setEntryFee(e.target.value)} />
            <button onClick={createGame} disabled={createState === "loading" || !address} className={primaryBtn}>
              {!address ? "Connect wallet to create" : createState === "loading" ? "Creating..." : "Create game"}
            </button>
            {createState === "error" && createError && <p className="mt-1 text-sm text-red-400">⚠ {createError}</p>}
            {createState === "success" && lastGameId && (
              <p className="mt-1 text-sm text-[#2DD8C5]">✓ Game created: {lastGameId}</p>
            )}
          </div>
        </div>

        {/* 2. Join game */}
        <div className="bg-[#0F1620] border border-[#1B232E] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs font-mono text-[#2DD8C5] bg-[#0A2E29] rounded px-2 py-0.5">02</span>
            <h2 className="text-base font-semibold text-gray-100">Join a game</h2>
          </div>
          <div className="space-y-3">
            <input className={inputClass} placeholder="Game ID (e.g. game_0)" disabled={!address}
              value={joinGameId} onChange={(e) => setJoinGameId(e.target.value)} />
            <input className={inputClass} type="number" placeholder="Amount to send (must match entry fee exactly)" disabled={!address}
              value={joinAmount} onChange={(e) => setJoinAmount(e.target.value)} />
            <button onClick={joinGame} disabled={joinState === "loading" || !address} className={secondaryBtn}>
              {!address ? "Connect wallet to join" : joinState === "loading" ? "Joining..." : "Join game"}
            </button>
            {joinState === "error" && joinError && <p className="mt-1 text-sm text-red-400">⚠ {joinError}</p>}
            {joinState === "success" && <p className="mt-1 text-sm text-[#2DD8C5]">✓ Joined the game</p>}
          </div>
        </div>

        {/* 3. Start game */}
        <div className="bg-[#0F1620] border border-[#1B232E] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs font-mono text-[#2DD8C5] bg-[#0A2E29] rounded px-2 py-0.5">03</span>
            <h2 className="text-base font-semibold text-gray-100">Start the game (host only)</h2>
          </div>
          <div className="space-y-3">
            <input className={inputClass} placeholder="Game ID" disabled={!address}
              value={startGameId} onChange={(e) => setStartGameId(e.target.value)} />
            <input className={inputClass} type="number" placeholder="Number of werewolves" disabled={!address}
              value={werewolfCount} onChange={(e) => setWerewolfCount(e.target.value)} />
            <button onClick={startGame} disabled={startState === "loading" || !address} className={secondaryBtn}>
              {!address ? "Connect wallet" : startState === "loading" ? "Starting..." : "Start game"}
            </button>
            {startState === "error" && startError && <p className="mt-1 text-sm text-red-400">⚠ {startError}</p>}
            {startState === "success" && <p className="mt-1 text-sm text-[#2DD8C5]">✓ Game started — night falls</p>}
          </div>
        </div>

        {/* 4. Night phase */}
        <div className="bg-[#0F1620] border border-[#1B232E] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs font-mono text-[#2DD8C5] bg-[#0A2E29] rounded px-2 py-0.5">04</span>
            <h2 className="text-base font-semibold text-gray-100">Night phase</h2>
          </div>
          <div className="space-y-3">
            <input className={inputClass} placeholder="Game ID" disabled={!address}
              value={nightGameId} onChange={(e) => setNightGameId(e.target.value)} />
            <input className={inputClass} placeholder="Target address (werewolves only)" disabled={!address}
              value={nightTarget} onChange={(e) => setNightTarget(e.target.value)} />
            <button onClick={submitNightAction} disabled={nightState === "loading" || !address} className={secondaryBtn}>
              {!address ? "Connect wallet" : nightState === "loading" ? "Submitting..." : "Submit night action"}
            </button>
            {nightState === "error" && nightError && <p className="text-sm text-red-400">⚠ {nightError}</p>}
            {nightState === "success" && <p className="text-sm text-[#2DD8C5]">✓ Action submitted</p>}

            <button onClick={resolveNight} disabled={resolveNightState === "loading" || !address} className={primaryBtn}>
              {resolveNightState === "loading" ? "Resolving (AI narration + consensus)..." : "Resolve night"}
            </button>
            {resolveNightState === "error" && resolveNightError && (
              <p className="text-sm text-red-400">⚠ {resolveNightError}</p>
            )}
            {nightChapter && (
              <p className="mt-1 text-sm text-gray-300 italic border-l-2 border-[#2DD8C5] pl-3">{nightChapter}</p>
            )}
          </div>
        </div>

        {/* 5. Day phase */}
        <div className="bg-[#0F1620] border border-[#1B232E] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs font-mono text-[#2DD8C5] bg-[#0A2E29] rounded px-2 py-0.5">05</span>
            <h2 className="text-base font-semibold text-gray-100">Day phase</h2>
          </div>
          <div className="space-y-3">
            <input className={inputClass} placeholder="Game ID" disabled={!address}
              value={dayGameId} onChange={(e) => setDayGameId(e.target.value)} />
            <input className={inputClass} placeholder="Target address to vote against" disabled={!address}
              value={dayTarget} onChange={(e) => setDayTarget(e.target.value)} />
            <button onClick={submitDayVote} disabled={dayState === "loading" || !address} className={secondaryBtn}>
              {!address ? "Connect wallet" : dayState === "loading" ? "Voting..." : "Submit day vote"}
            </button>
            {dayState === "error" && dayError && <p className="text-sm text-red-400">⚠ {dayError}</p>}
            {dayState === "success" && <p className="text-sm text-[#2DD8C5]">✓ Vote submitted</p>}

            <button onClick={resolveDay} disabled={resolveDayState === "loading" || !address} className={primaryBtn}>
              {resolveDayState === "loading" ? "Resolving (AI narration + consensus)..." : "Resolve day"}
            </button>
            {resolveDayState === "error" && resolveDayError && (
              <p className="text-sm text-red-400">⚠ {resolveDayError}</p>
            )}
            {dayChapter && (
              <p className="mt-1 text-sm text-gray-300 italic border-l-2 border-[#2DD8C5] pl-3">{dayChapter}</p>
            )}
          </div>
        </div>

        {/* 6. View state */}
        <div className="bg-[#0F1620] border border-[#1B232E] rounded-2xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <span className="text-xs font-mono text-[#2DD8C5] bg-[#0A2E29] rounded px-2 py-0.5">06</span>
            <h2 className="text-base font-semibold text-gray-100">Game state</h2>
          </div>
          <div className="space-y-3">
            <input className={inputClass} placeholder="Game ID"
              value={viewGameId} onChange={(e) => setViewGameId(e.target.value)} />
            <button onClick={viewGame} disabled={viewState === "loading"} className={secondaryBtn}>
              {viewState === "loading" ? "Loading..." : "View game"}
            </button>
            {viewState === "error" && viewError && <p className="text-sm text-red-400">⚠ {viewError}</p>}
            {viewData && (
              <pre className="bg-[#0A0E12] border border-[#1B232E] rounded-lg p-4 text-xs text-gray-400 overflow-auto">
                {JSON.stringify(viewData, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2)}
              </pre>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-[#161D26] py-6 text-center text-xs text-gray-600">
        WerewolfArena — an Intelligent Contract on GenLayer
      </footer>
    </main>
  );
}
