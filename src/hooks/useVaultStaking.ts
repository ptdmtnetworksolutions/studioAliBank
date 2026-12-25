'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { ethers } from 'ethers';
import { AliBankVaultABI } from '@/lib/abi/AliBankVault';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { firebaseConfig } from '@/firebase/config';
import { getStoredAuthTokens, triggerFirestoreSync, proxyGetDoc } from '@/lib/firestore-proxy-client';

const VAULT_ADDRESS_DEFAULT = '0x56268032A3B3E64CFeF1916d591087CF8dF40945';
const APY = 0.12; // 12% APY

const FALLBACK_ETH_RPCS = [
  "https://rpc.ankr.com/eth",
  "https://ethereum-rpc.publicnode.com",
  "https://1rpc.io/eth",
  "https://cloudflare-eth.com"
];

export function useVaultStaking(walletAddress: string | null, userId: string | null) {
  const [stakedEth, setStakedEth] = useState<number>(0);
  const [depositTimestamp, setDepositTimestamp] = useState<number>(0);
  const [lastClaimedTimestamp, setLastClaimedTimestamp] = useState<number>(0);
  const [alxPrice, setAlxPrice] = useState<number>(0);
  const [ethPrice, setEthPrice] = useState<number>(2420);
  const [accruedRewards, setAccruedRewards] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [claimSuccess, setClaimSuccess] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string | null>(null);

  // Simpan nilai terbaru dalam ref agar interval ticking tidak menggunakan nilai state yang usang
  const stakedEthRef = useRef(0);
  const depositTimestampRef = useRef(0);
  const lastClaimedTimestampRef = useRef(0);
  const ethPriceRef = useRef(2420);
  const alxPriceRef = useRef(0);

  useEffect(() => { stakedEthRef.current = stakedEth; }, [stakedEth]);
  useEffect(() => { depositTimestampRef.current = depositTimestamp; }, [depositTimestamp]);
  useEffect(() => { lastClaimedTimestampRef.current = lastClaimedTimestamp; }, [lastClaimedTimestamp]);
  useEffect(() => { ethPriceRef.current = ethPrice; }, [ethPrice]);
  useEffect(() => { alxPriceRef.current = alxPrice; }, [alxPrice]);

  // 1. Subscribe ke lastClaimedTimestamp di Firestore + fallback proxy untuk Tor/WebChannel
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const syncTimestampViaProxy = async () => {
      try {
        const res = await proxyGetDoc(`users/${userId}`);
        if (!cancelled && res.ok && res.exists && res.data) {
          const ts = Number(res.data.lastClaimedTimestamp || 0);
          setLastClaimedTimestamp(ts);
        }
      } catch {}
    };

    syncTimestampViaProxy();
    if (typeof window !== 'undefined') {
      window.addEventListener('alibank-firestore-sync', syncTimestampViaProxy);
    }

    let unsubscribe = () => {};
    try {
      const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
      const db = getFirestore(app);
      const userDocRef = doc(db, 'users', userId);

      unsubscribe = onSnapshot(
        userDocRef,
        (docSnap) => {
          if (cancelled) return;
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.lastClaimedTimestamp) {
              setLastClaimedTimestamp(Number(data.lastClaimedTimestamp));
            } else {
              setLastClaimedTimestamp(0);
            }
          }
        },
        () => {}
      );
    } catch (e) {
      console.error("Gagal men-subscribe data user dari Firestore:", e);
    }

    return () => {
      cancelled = true;
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('alibank-firestore-sync', syncTimestampViaProxy);
      }
    };
  }, [userId]);

  // 2. Mengambil data on-chain dan harga pasar secara periodik
  const fetchOnChainData = useCallback(async () => {
    if (!walletAddress || !walletAddress.startsWith('0x') || walletAddress === '0xNoWalletInitialized') {
      setStakedEth(0);
      setDepositTimestamp(0);
      setIsLoading(false);
      return;
    }

    let dynamicRpc = "";
    let infuraId = "";
    let dynamicAddress = VAULT_ADDRESS_DEFAULT;
    let currentAlxPrice = 0;

    // Ambil konfigurasi API & RPC dari Firestore (fallback ke proxy jika WebChannel diblokir)
    try {
      const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
      const db = getFirestore(app);

      const keySnap = await getDoc(doc(db, "system", "public_keys"));
      if (keySnap.exists()) {
        const data = keySnap.data();
        if (data.ethereumRpcUrl) dynamicRpc = data.ethereumRpcUrl;
        if (data.infuraProjectId) infuraId = data.infuraProjectId;
        if (data.vaultContractAddress) dynamicAddress = data.vaultContractAddress;
      }

      const liqSnap = await getDoc(doc(db, "system", "liquidity"));
      if (liqSnap.exists()) {
        const data = liqSnap.data();
        if (data.lastAlxPriceUsdt) {
          currentAlxPrice = data.lastAlxPriceUsdt;
          setAlxPrice(data.lastAlxPriceUsdt);
        }
      }
    } catch (e) {
      console.warn("Firestore RPC fetch failed, trying proxy fallback:", e);
    }

    if (!dynamicRpc && !infuraId) {
      try {
        const [keyProxy, liqProxy] = await Promise.all([
          proxyGetDoc('system/public_keys'),
          proxyGetDoc('system/liquidity'),
        ]);
        if (keyProxy.ok && keyProxy.data) {
          if (keyProxy.data.ethereumRpcUrl) dynamicRpc = keyProxy.data.ethereumRpcUrl;
          if (keyProxy.data.infuraProjectId) infuraId = keyProxy.data.infuraProjectId;
          if (keyProxy.data.vaultContractAddress) dynamicAddress = keyProxy.data.vaultContractAddress;
        }
        if (liqProxy.ok && typeof liqProxy.data?.lastAlxPriceUsdt === 'number' && Number.isFinite(liqProxy.data.lastAlxPriceUsdt)) {
          currentAlxPrice = liqProxy.data.lastAlxPriceUsdt;
          setAlxPrice(liqProxy.data.lastAlxPriceUsdt);
        }
      } catch {}
    }

    // Ambil harga pasar ALX riil dari on-chain DEX pool oracle
    try {
      const alxRes = await fetch('/api/market/ticker?symbol=ALXUSDT', { cache: 'no-store' });
      if (alxRes.ok) {
        const alxData = await alxRes.json();
        const p = parseFloat(alxData?.lastPrice || '0');
        if (p > 0) {
          currentAlxPrice = p;
          setAlxPrice(p);
        }
      }
    } catch {}

    // Ambil harga pasar ETH/USDT
    let currentEthPrice = 2420;
    try {
      const res = await fetch('/api/market/ticker?symbols=["ETHUSDT"]');
      if (res.ok) {
        const data = await res.json();
        const ethData = data.find((d: any) => d.symbol === 'ETHUSDT');
        if (ethData?.lastPrice) {
          currentEthPrice = parseFloat(ethData.lastPrice);
          setEthPrice(currentEthPrice);
        }
      }
    } catch (e) {
      // Fallback ke Binance API langsung jika API internal gagal
      try {
        const res = await fetch('/api/market/ticker?symbol=ETHUSDT');
        const data = await res.json();
        if (data.price) {
          currentEthPrice = parseFloat(data.price);
          setEthPrice(currentEthPrice);
        }
      } catch {}
    }

    // Ambil Saldo On-chain & Timestamp Deposit dari Ethereum RPC
    const rpcsToTry = [];
    if (infuraId) {
      rpcsToTry.push(`https://mainnet.infura.io/v3/${infuraId}`);
    }
    if (dynamicRpc) rpcsToTry.push(dynamicRpc);
    rpcsToTry.push(...FALLBACK_ETH_RPCS);

    let success = false;
    for (const rpcUrl of rpcsToTry) {
      try {
        const provider = new ethers.JsonRpcProvider(rpcUrl, undefined, {
          staticNetwork: ethers.Network.from(1)
        });
        const contract = new ethers.Contract(dynamicAddress, AliBankVaultABI, provider);
        
        const [balanceWei, timestamp] = await Promise.all([
          contract.balances(walletAddress),
          contract.depositTimestamps(walletAddress)
        ]);

        setStakedEth(parseFloat(ethers.formatEther(balanceWei)));
        setDepositTimestamp(Number(timestamp));
        success = true;
        break;
      } catch (err) {
        console.warn(`Gagal membaca saldo staking dari RPC ${rpcUrl}:`, err);
      }
    }

    if (!success) {
      console.error("Gagal menyinkronkan data staking dari semua node RPC.");
    }
    setIsLoading(false);
  }, [walletAddress]);

  useEffect(() => {
    fetchOnChainData();
    const interval = setInterval(fetchOnChainData, 30000);
    return () => clearInterval(interval);
  }, [fetchOnChainData]);

  // 3. Counter berdetak (Ticking) setiap 1 detik
  useEffect(() => {
    const timer = setInterval(() => {
      const staked = stakedEthRef.current;
      const depTime = depositTimestampRef.current;
      const lastClaim = lastClaimedTimestampRef.current;
      const ethP = ethPriceRef.current;
      const alxP = alxPriceRef.current;

      if (staked <= 0 || depTime === 0) {
        setAccruedRewards(0);
        return;
      }

      // Mulai menghitung waktu staking efektif
      const effectiveStart = Math.max(depTime, lastClaim);
      const now = Math.floor(Date.now() / 1000);
      const duration = Math.max(0, now - effectiveStart);

      // Hitung reward ALX: Staked_ETH * APY * (duration / 365_days) * (harga_ETH / harga_ALX)
      const rewards = alxP > 0 && Number.isFinite(alxP) && Number.isFinite(ethP) ? staked * APY * (duration / 31536000) * (ethP / alxP) : 0;
      setAccruedRewards(rewards);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // 4. Kirim request klaim ke backend dengan header otentikasi & pembaruan state instan
  const claimYield = useCallback(async () => {
    if (!userId) return;
    setIsClaiming(true);
    setClaimError(null);
    setClaimSuccess(false);

    try {
      const { idToken, refreshToken } = getStoredAuthTokens();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/crypto/claim-rewards', {
        method: 'POST',
        headers,
        body: JSON.stringify({ userId, idToken, refreshToken })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengklaim yield');
      }

      const nowSec = Math.floor(Date.now() / 1000);
      setLastClaimedTimestamp(nowSec);
      lastClaimedTimestampRef.current = nowSec;
      setAccruedRewards(0);
      setClaimSuccess(true);
      triggerFirestoreSync();
      await fetchOnChainData();
    } catch (err: any) {
      setClaimError(err.message || 'Terjadi kesalahan saat mengklaim yield.');
    } finally {
      setIsClaiming(false);
    }
  }, [userId, fetchOnChainData]);

  const resetClaimState = useCallback(() => {
    setClaimSuccess(false);
    setClaimError(null);
  }, []);

  return {
    stakedEth,
    depositTimestamp,
    lastClaimedTimestamp,
    accruedRewards,
    alxPrice,
    ethPrice,
    isLoading,
    isClaiming,
    claimSuccess,
    claimError,
    claimYield,
    resetClaimState,
    refetch: fetchOnChainData
  };
}
