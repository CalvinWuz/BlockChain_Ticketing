// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title BlockTicket
 * @notice Decentralized event ticketing & check-in verification (Blockchain Fundamental COMP6873001, Group 4).
 * @dev Role:
 *      - DEFAULT_ADMIN_ROLE : grant/revoke ORGANIZER_ROLE & STAFF_ROLE
 *      - ORGANIZER_ROLE     : createEvent, setEventActive, withdrawFunds (khusus acara miliknya)
 *      - STAFF_ROLE         : checkInTicket
 *      - Attendee           : semua wallet, bisa buyTicket
 */
contract BlockTicket is AccessControl, ReentrancyGuard {
    bytes32 public constant ORGANIZER_ROLE = keccak256("ORGANIZER_ROLE");
    bytes32 public constant STAFF_ROLE = keccak256("STAFF_ROLE");

    struct Event {
        uint256 eventId;
        address organizer;
        uint256 ticketPrice;
        uint256 maxTickets;
        uint256 ticketsSold;
        bool isActive;
        uint256 fundsBalance;
    }

    struct Ticket {
        uint256 ticketId;
        uint256 eventId;
        address owner;
        bool isCheckedIn;
        uint256 purchasedAt;
    }

    uint256 private _nextEventId = 1;
    uint256 private _nextTicketId = 1;

    mapping(uint256 => Event) private _events;
    mapping(uint256 => Ticket) private _tickets;
    mapping(address => uint256[]) private _organizerEventIds;
    mapping(address => uint256[]) private _ownerTicketIds;

    event EventCreated(uint256 indexed eventId, address indexed organizer, uint256 ticketPrice, uint256 maxTickets);
    event TicketPurchased(uint256 indexed ticketId, uint256 indexed eventId, address indexed buyer, uint256 pricePaid);
    event TicketCheckedIn(uint256 indexed ticketId, uint256 indexed eventId, address indexed staff, uint256 checkedInAt);
    event FundsWithdrawn(uint256 indexed eventId, address indexed organizer, uint256 amount);
    event EventStatusChanged(uint256 indexed eventId, bool isActive);

    modifier eventExists(uint256 eventId) {
        require(_events[eventId].organizer != address(0), "Event does not exist");
        _;
    }

    modifier ticketExists(uint256 ticketId) {
        require(_tickets[ticketId].owner != address(0), "Ticket does not exist");
        _;
    }

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // ------------------------------------------------------------------
    // Organizer
    // ------------------------------------------------------------------

    /// @notice Membuat acara baru. eventId dikirim lewat event log EventCreated.
    function createEvent(uint256 ticketPrice, uint256 maxTickets)
        external
        onlyRole(ORGANIZER_ROLE)
        returns (uint256 eventId)
    {
        require(ticketPrice > 0, "Ticket price must be greater than 0");
        require(maxTickets > 0, "Max tickets must be greater than 0");

        eventId = _nextEventId;
        _nextEventId += 1;

        _events[eventId] = Event({
            eventId: eventId,
            organizer: msg.sender,
            ticketPrice: ticketPrice,
            maxTickets: maxTickets,
            ticketsSold: 0,
            isActive: true,
            fundsBalance: 0
        });
        _organizerEventIds[msg.sender].push(eventId);

        emit EventCreated(eventId, msg.sender, ticketPrice, maxTickets);
    }

    /// @notice Membuka / menutup penjualan tiket untuk acara milik organizer.
    function setEventActive(uint256 eventId, bool active)
        external
        onlyRole(ORGANIZER_ROLE)
        eventExists(eventId)
    {
        Event storage evt = _events[eventId];
        require(evt.organizer == msg.sender, "Not the event organizer");
        require(evt.isActive != active, "Status unchanged");

        evt.isActive = active;
        emit EventStatusChanged(eventId, active);
    }

    /// @notice Menarik seluruh hasil penjualan tiket dari acara milik organizer.
    /// @dev Pola checks-effects-interactions + nonReentrant.
    function withdrawFunds(uint256 eventId)
        external
        nonReentrant
        onlyRole(ORGANIZER_ROLE)
        eventExists(eventId)
    {
        Event storage evt = _events[eventId];
        require(evt.organizer == msg.sender, "Not the event organizer");

        uint256 amount = evt.fundsBalance;
        require(amount > 0, "No funds to withdraw");

        evt.fundsBalance = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "ETH transfer failed");

        emit FundsWithdrawn(eventId, msg.sender, amount);
    }

    // ------------------------------------------------------------------
    // Attendee
    // ------------------------------------------------------------------

    /// @notice Membeli 1 tiket. msg.value harus sama persis dengan ticketPrice.
    function buyTicket(uint256 eventId)
        external
        payable
        nonReentrant
        eventExists(eventId)
        returns (uint256 ticketId)
    {
        Event storage evt = _events[eventId];
        require(evt.isActive == true, "Event is not active");
        require(evt.ticketsSold < evt.maxTickets, "Event sold out");
        require(msg.value == evt.ticketPrice, "Incorrect ETH amount");

        evt.ticketsSold += 1;
        evt.fundsBalance += msg.value;

        ticketId = _nextTicketId;
        _nextTicketId += 1;

        _tickets[ticketId] = Ticket({
            ticketId: ticketId,
            eventId: eventId,
            owner: msg.sender,
            isCheckedIn: false,
            purchasedAt: block.timestamp
        });
        _ownerTicketIds[msg.sender].push(ticketId);

        emit TicketPurchased(ticketId, eventId, msg.sender, msg.value);
    }

    // ------------------------------------------------------------------
    // Check-in Staff
    // ------------------------------------------------------------------

    /// @notice Check-in tiket. Ditolak jika tiket tidak ada atau sudah check-in.
    function checkInTicket(uint256 ticketId)
        external
        onlyRole(STAFF_ROLE)
        ticketExists(ticketId)
    {
        Ticket storage ticket = _tickets[ticketId];
        require(!ticket.isCheckedIn, "Ticket already checked in");

        ticket.isCheckedIn = true;
        emit TicketCheckedIn(ticketId, ticket.eventId, msg.sender, block.timestamp);
    }

    // ------------------------------------------------------------------
    // View functions
    // ------------------------------------------------------------------

    function getEventDetails(uint256 eventId) external view eventExists(eventId) returns (Event memory) {
        return _events[eventId];
    }

    function getTicket(uint256 ticketId) external view ticketExists(ticketId) returns (Ticket memory) {
        return _tickets[ticketId];
    }

    /// @notice true jika tiket ada dan belum check-in.
    function isTicketValid(uint256 ticketId) external view returns (bool) {
        Ticket storage ticket = _tickets[ticketId];
        return ticket.owner != address(0) && !ticket.isCheckedIn;
    }

    function getAllEvents() external view returns (Event[] memory) {
        uint256 total = _nextEventId - 1;
        Event[] memory result = new Event[](total);
        for (uint256 i = 0; i < total; i++) {
            result[i] = _events[i + 1];
        }
        return result;
    }

    function getEventsByOrganizer(address organizer) external view returns (Event[] memory) {
        uint256[] storage ids = _organizerEventIds[organizer];
        Event[] memory result = new Event[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            result[i] = _events[ids[i]];
        }
        return result;
    }

    function getTicketsByOwner(address owner) external view returns (Ticket[] memory) {
        uint256[] storage ids = _ownerTicketIds[owner];
        Ticket[] memory result = new Ticket[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            result[i] = _tickets[ids[i]];
        }
        return result;
    }

    function totalEvents() external view returns (uint256) {
        return _nextEventId - 1;
    }

    function totalTickets() external view returns (uint256) {
        return _nextTicketId - 1;
    }
}
