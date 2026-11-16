import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { BrowserProvider, Contract, JsonRpcProvider, getAddress } from 'ethers'
import {
  CONTRACT_ABI,
  CONTRACT_ADDRESS,
  PUBLIC_SEPOLIA_RPC,
  ROLES,
  SEPOLIA_CHAIN_ID,
  SEPOLIA_CHAIN_ID_HEX,
  SEPOLIA_NETWORK_PARAMS,
  isContractConfigured,
} from '../config/contract'
import { ensureUserRow, fetchUserProfile, isSupabaseConfigured, saveUserProfile } from '../config/supabase'
import { getErrorMessage } from '../utils/helpers'

const Web3Context = createContext(null)

const DISCONNECT_FLAG = 'blockticket:manual-disconnect'
const EMPTY_ROLES = { isAdmin: false, isOrganizer: false, isStaff: false, isAttendee: false }

// Provider publik untuk membaca data on-chain saat wallet belum terhubung / beda jaringan
const publicProvider = new JsonRpcProvider(PUBLIC_SEPOLIA_RPC, SEPOLIA_CHAIN_ID, { staticNetwork: true })

const storage = {
  get(key) {
    try {
      return window.localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(key, value)
    } catch {
      // storage tidak tersedia (private mode), abaikan
    }
  },
  remove(key) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // storage tidak tersedia (private mode), abaikan
    }
  },
}

export function Web3Provider({ children }) {
  const [account, setAccount] = useState(null)
  const [chainId, setChainId] = useState(null)
  const [browserProvider, setBrowserProvider] = useState(null)
  const [signer, setSigner] = useState(null)
  const [isConnecting, setIsConnecting] = useState(false)

  const [roles, setRoles] = useState(EMPTY_ROLES)
  const [rolesLoading, setRolesLoading] = useState(false)

  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)

  const [error, setError] = useState('')

  const accountRef = useRef(null)
  const rolesRequestRef = useRef(0)
  const profileRequestRef = useRef(0)

  const hasMetaMask = typeof window !== 'undefined' && Boolean(window.ethereum)
  const isCorrectNetwork = chainId === SEPOLIA_CHAIN_ID

  // -------------------------------------------------------------------------
  // Wallet
  // -------------------------------------------------------------------------

  const resetWallet = useCallback(() => {
    accountRef.current = null
    setAccount(null)
    setChainId(null)
    setBrowserProvider(null)
    setSigner(null)
    setRoles(EMPTY_ROLES)
    setProfile(null)
  }, [])

  const setupWallet = useCallback(async (address) => {
    // Selalu buat BrowserProvider baru agar tidak terkena error "network changed" di ethers v6
    const provider = new BrowserProvider(window.ethereum)
    const network = await provider.getNetwork()
    const walletSigner = await provider.getSigner(address)
    const checksumAddress = getAddress(address)

    accountRef.current = checksumAddress
    setBrowserProvider(provider)
    setSigner(walletSigner)
    setAccount(checksumAddress)
    setChainId(Number(network.chainId))
  }, [])

  const switchToSepolia = useCallback(async () => {
    if (!window.ethereum) return
    try {
      await window.ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: SEPOLIA_CHAIN_ID_HEX }],
      })
    } catch (switchError) {
      const code = switchError?.code ?? switchError?.data?.originalError?.code
      if (code === 4902) {
        // Sepolia belum ada di MetaMask, tambahkan dulu
        await window.ethereum.request({ method: 'wallet_addEthereumChain', params: [SEPOLIA_NETWORK_PARAMS] })
      } else {
        throw switchError
      }
    }
  }, [])

  const connectWallet = useCallback(async () => {
    setError('')
    if (!window.ethereum) {
      setError('MetaMask tidak terdeteksi. Install ekstensi MetaMask lalu muat ulang halaman.')
      return
    }

    setIsConnecting(true)
    try {
      const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' })
      if (!accounts?.length) throw new Error('Tidak ada akun yang dipilih di MetaMask.')

      const currentChainId = await window.ethereum.request({ method: 'eth_chainId' })
      if (String(currentChainId).toLowerCase() !== SEPOLIA_CHAIN_ID_HEX) {
        await switchToSepolia()
      }

      storage.remove(DISCONNECT_FLAG)
      await setupWallet(accounts[0])
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsConnecting(false)
    }
  }, [setupWallet, switchToSepolia])

  const disconnectWallet = useCallback(async () => {
    storage.set(DISCONNECT_FLAG, '1')
    try {
      // Didukung MetaMask: mencabut izin situs agar benar-benar terputus
      await window.ethereum?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] })
    } catch {
      // wallet lama tidak mendukung wallet_revokePermissions, cukup reset state lokal
    }
    resetWallet()
  }, [resetWallet])

  // Auto-connect jika situs sudah pernah diberi izin
  useEffect(() => {
    if (!window.ethereum || storage.get(DISCONNECT_FLAG)) return
    let cancelled = false

    window.ethereum
      .request({ method: 'eth_accounts' })
      .then((accounts) => {
        if (!cancelled && accounts?.length) return setupWallet(accounts[0])
        return null
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [setupWallet])

  // Dengarkan perubahan akun & jaringan dari MetaMask
  useEffect(() => {
    const ethereum = window.ethereum
    if (!ethereum?.on) return

    const handleAccountsChanged = (accounts) => {
      if (!accounts?.length) {
        resetWallet()
      } else {
        setupWallet(accounts[0]).catch((err) => setError(getErrorMessage(err)))
      }
    }

    const handleChainChanged = (hexChainId) => {
      if (accountRef.current) {
        setupWallet(accountRef.current).catch((err) => setError(getErrorMessage(err)))
      } else {
        setChainId(parseInt(hexChainId, 16))
      }
    }

    ethereum.on('accountsChanged', handleAccountsChanged)
    ethereum.on('chainChanged', handleChainChanged)

    return () => {
      ethereum.removeListener?.('accountsChanged', handleAccountsChanged)
      ethereum.removeListener?.('chainChanged', handleChainChanged)
    }
  }, [resetWallet, setupWallet])

  // -------------------------------------------------------------------------
  // Contract instances
  // -------------------------------------------------------------------------

  /** Contract dengan signer: untuk transaksi (null jika wallet belum siap / salah jaringan) */
  const contract = useMemo(() => {
    if (!isContractConfigured || !signer || !isCorrectNetwork) return null
    return new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer)
  }, [signer, isCorrectNetwork])

  /** Contract read-only: pakai provider wallet jika di Sepolia, selain itu RPC publik */
  const readContract = useMemo(() => {
    if (!isContractConfigured) return null
    const runner = browserProvider && isCorrectNetwork ? browserProvider : publicProvider
    return new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, runner)
  }, [browserProvider, isCorrectNetwork])

  // -------------------------------------------------------------------------
  // Role detection (on-chain)
  // -------------------------------------------------------------------------

  const refreshRoles = useCallback(async () => {
    const requestId = ++rolesRequestRef.current

    if (!account) {
      setRoles(EMPTY_ROLES)
      return
    }
    if (!readContract) {
      setRoles({ ...EMPTY_ROLES, isAttendee: true })
      return
    }

    setRolesLoading(true)
    try {
      const [isAdmin, isOrganizer, isStaff] = await Promise.all([
        readContract.hasRole(ROLES.DEFAULT_ADMIN_ROLE, account),
        readContract.hasRole(ROLES.ORGANIZER_ROLE, account),
        readContract.hasRole(ROLES.STAFF_ROLE, account),
      ])
      if (requestId === rolesRequestRef.current) {
        setRoles({ isAdmin, isOrganizer, isStaff, isAttendee: true })
      }
    } catch (err) {
      if (requestId === rolesRequestRef.current) {
        setRoles({ ...EMPTY_ROLES, isAttendee: true })
        setError(`Gagal membaca role dari smart contract: ${getErrorMessage(err)}`)
      }
    } finally {
      if (requestId === rolesRequestRef.current) setRolesLoading(false)
    }
  }, [account, readContract])

  useEffect(() => {
    refreshRoles()
  }, [refreshRoles])

  // -------------------------------------------------------------------------
  // Profil off-chain (Supabase)
  // -------------------------------------------------------------------------

  const refreshProfile = useCallback(async () => {
    const requestId = ++profileRequestRef.current

    if (!account || !isSupabaseConfigured) {
      setProfile(null)
      return
    }

    setProfileLoading(true)
    try {
      await ensureUserRow(account)
      const data = await fetchUserProfile(account)
      if (requestId === profileRequestRef.current) setProfile(data)
    } catch (err) {
      if (requestId === profileRequestRef.current) {
        setError(`Gagal memuat profil dari Supabase: ${getErrorMessage(err)}`)
      }
    } finally {
      if (requestId === profileRequestRef.current) setProfileLoading(false)
    }
  }, [account])

  useEffect(() => {
    refreshProfile()
  }, [refreshProfile])

  const saveProfile = useCallback(
    async ({ name, email }) => {
      if (!account || !signer) throw new Error('Hubungkan wallet terlebih dahulu.')
      // Nama profil ditandatangani wallet agar tidak bisa dipalsukan lewat API database
      const data = await saveUserProfile({ signer, walletAddress: account, name, email })
      setProfile(data)
      return data
    },
    [account, signer],
  )

  const value = useMemo(
    () => ({
      // wallet
      account,
      chainId,
      hasMetaMask,
      isConnecting,
      isCorrectNetwork,
      connectWallet,
      disconnectWallet,
      switchToSepolia,
      // ethers
      provider: browserProvider,
      signer,
      contract,
      readContract,
      // roles
      roles,
      rolesLoading,
      refreshRoles,
      // profil
      profile,
      profileLoading,
      saveProfile,
      refreshProfile,
      // error global
      error,
      setError,
      clearError: () => setError(''),
    }),
    [
      account,
      chainId,
      hasMetaMask,
      isConnecting,
      isCorrectNetwork,
      connectWallet,
      disconnectWallet,
      switchToSepolia,
      browserProvider,
      signer,
      contract,
      readContract,
      roles,
      rolesLoading,
      refreshRoles,
      profile,
      profileLoading,
      saveProfile,
      refreshProfile,
      error,
    ],
  )

  return <Web3Context.Provider value={value}>{children}</Web3Context.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useWeb3() {
  const context = useContext(Web3Context)
  if (!context) throw new Error('useWeb3 harus dipakai di dalam <Web3Provider>')
  return context
}
