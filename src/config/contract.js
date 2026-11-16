import { ZeroHash, id, isAddress } from 'ethers'

// Ganti lewat .env (VITE_CONTRACT_ADDRESS) atau langsung ganti placeholder di bawah
export const CONTRACT_ADDRESS =
  import.meta.env.VITE_CONTRACT_ADDRESS || '0xYourDeployedContractAddressHere'

export const isContractConfigured = isAddress(CONTRACT_ADDRESS)

// Block saat contract di-deploy, untuk membaca riwayat role (RoleGranted / RoleRevoked)
export const CONTRACT_DEPLOY_BLOCK = Number(import.meta.env.VITE_CONTRACT_DEPLOY_BLOCK || 0)

export const SEPOLIA_CHAIN_ID = 11155111
export const SEPOLIA_CHAIN_ID_HEX = '0xaa36a7'
export const SEPOLIA_EXPLORER = 'https://sepolia.etherscan.io'
export const PUBLIC_SEPOLIA_RPC =
  import.meta.env.VITE_SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com'

export const SEPOLIA_NETWORK_PARAMS = {
  chainId: SEPOLIA_CHAIN_ID_HEX,
  chainName: 'Sepolia',
  nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: [PUBLIC_SEPOLIA_RPC],
  blockExplorerUrls: [SEPOLIA_EXPLORER],
}

// Hash role sama persis dengan keccak256("...") di BlockTicket.sol
export const ROLES = {
  DEFAULT_ADMIN_ROLE: ZeroHash,
  ORGANIZER_ROLE: id('ORGANIZER_ROLE'),
  STAFF_ROLE: id('STAFF_ROLE'),
}

export const ROLE_LABELS = {
  [ROLES.DEFAULT_ADMIN_ROLE]: 'Admin',
  [ROLES.ORGANIZER_ROLE]: 'Organizer',
  [ROLES.STAFF_ROLE]: 'Check-in Staff',
}

/**
 * ABI lengkap BlockTicket.sol (format human-readable ethers v6), dihasilkan dari
 * kompilasi solc 0.8.38 + OpenZeppelin Contracts 5.6.1. Mencakup semua function,
 * event, dan custom error (termasuk turunan AccessControl & ReentrancyGuard).
 * JSON ABI dari tombol "Copy ABI" di Remix juga bisa ditempel langsung di sini.
 */
export const CONTRACT_ABI = [
  'constructor()',

  // Custom errors (AccessControl & ReentrancyGuard)
  'error AccessControlBadConfirmation()',
  'error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)',
  'error ReentrancyGuardReentrantCall()',

  // Events
  'event EventCreated(uint256 indexed eventId, address indexed organizer, uint256 ticketPrice, uint256 maxTickets)',
  'event EventStatusChanged(uint256 indexed eventId, bool isActive)',
  'event FundsWithdrawn(uint256 indexed eventId, address indexed organizer, uint256 amount)',
  'event RoleAdminChanged(bytes32 indexed role, bytes32 indexed previousAdminRole, bytes32 indexed newAdminRole)',
  'event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender)',
  'event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender)',
  'event TicketCheckedIn(uint256 indexed ticketId, uint256 indexed eventId, address indexed staff, uint256 checkedInAt)',
  'event TicketPurchased(uint256 indexed ticketId, uint256 indexed eventId, address indexed buyer, uint256 pricePaid)',

  // Role constants
  'function DEFAULT_ADMIN_ROLE() view returns (bytes32)',
  'function ORGANIZER_ROLE() view returns (bytes32)',
  'function STAFF_ROLE() view returns (bytes32)',

  // Write functions
  'function buyTicket(uint256 eventId) payable returns (uint256 ticketId)',
  'function checkInTicket(uint256 ticketId)',
  'function createEvent(uint256 ticketPrice, uint256 maxTickets) returns (uint256 eventId)',
  'function setEventActive(uint256 eventId, bool active)',
  'function withdrawFunds(uint256 eventId)',

  // AccessControl
  'function getRoleAdmin(bytes32 role) view returns (bytes32)',
  'function grantRole(bytes32 role, address account)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
  'function renounceRole(bytes32 role, address callerConfirmation)',
  'function revokeRole(bytes32 role, address account)',
  'function supportsInterface(bytes4 interfaceId) view returns (bool)',

  // View functions
  'function getAllEvents() view returns ((uint256 eventId, address organizer, uint256 ticketPrice, uint256 maxTickets, uint256 ticketsSold, bool isActive, uint256 fundsBalance)[])',
  'function getEventDetails(uint256 eventId) view returns ((uint256 eventId, address organizer, uint256 ticketPrice, uint256 maxTickets, uint256 ticketsSold, bool isActive, uint256 fundsBalance))',
  'function getEventsByOrganizer(address organizer) view returns ((uint256 eventId, address organizer, uint256 ticketPrice, uint256 maxTickets, uint256 ticketsSold, bool isActive, uint256 fundsBalance)[])',
  'function getTicket(uint256 ticketId) view returns ((uint256 ticketId, uint256 eventId, address owner, bool isCheckedIn, uint256 purchasedAt))',
  'function getTicketsByOwner(address owner) view returns ((uint256 ticketId, uint256 eventId, address owner, bool isCheckedIn, uint256 purchasedAt)[])',
  'function isTicketValid(uint256 ticketId) view returns (bool)',
  'function totalEvents() view returns (uint256)',
  'function totalTickets() view returns (uint256)',
]
