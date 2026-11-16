// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "remix_tests.sol";
import "remix_accounts.sol";
import "../contracts/BlockTicket.sol";
import "./TicketActor.sol";

/**
 * @title BlockTicketTest
 * @dev Jalankan dari tab "Solidity Unit Testing" di Remix IDE.
 *      Test contract ini dideploy oleh account-0 lalu men-deploy BlockTicket, sehingga
 *      test contract memegang DEFAULT_ADMIN_ROLE. Organizer/Staff/Attendee/Outsider adalah
 *      TicketActor (lihat tests/TicketActor.sol) agar masing-masing punya alamat sendiri.
 *      Urutan eksekusi mengikuti urutan fungsi di file ini.
 */
contract BlockTicketTest {
    uint256 constant TICKET_PRICE = 0.01 ether;
    uint256 constant MAX_TICKETS = 100;

    BlockTicket blockTicket;

    TicketActor organizer;
    TicketActor otherOrganizer;
    TicketActor staff;
    TicketActor attendee;
    TicketActor outsider;

    address adminAccount;
    address organizerAccount;
    address staffAccount;
    address attendeeAccount;

    bytes32 ORGANIZER_ROLE;
    bytes32 STAFF_ROLE;

    uint256 eventId;
    uint256 ticketId;

    /// #sender: account-0
    function beforeAll() public {
        adminAccount = TestsAccounts.getAccount(0);
        organizerAccount = TestsAccounts.getAccount(1);
        staffAccount = TestsAccounts.getAccount(2);
        attendeeAccount = TestsAccounts.getAccount(3);

        blockTicket = new BlockTicket();

        organizer = new TicketActor(blockTicket);
        otherOrganizer = new TicketActor(blockTicket);
        staff = new TicketActor(blockTicket);
        attendee = new TicketActor(blockTicket);
        outsider = new TicketActor(blockTicket);

        ORGANIZER_ROLE = blockTicket.ORGANIZER_ROLE();
        STAFF_ROLE = blockTicket.STAFF_ROLE();
    }

    // ==================================================================
    // 1. Pemberian role oleh Admin
    // ==================================================================

    /// #sender: account-0
    function testAdminGrantRoles() public {
        Assert.equal(msg.sender, adminAccount, "Harus dipanggil account-0");
        Assert.ok(blockTicket.hasRole(blockTicket.DEFAULT_ADMIN_ROLE(), address(this)), "Deployer harus admin");

        blockTicket.grantRole(ORGANIZER_ROLE, address(organizer));
        blockTicket.grantRole(ORGANIZER_ROLE, address(otherOrganizer));
        blockTicket.grantRole(STAFF_ROLE, address(staff));
        blockTicket.grantRole(ORGANIZER_ROLE, organizerAccount);
        blockTicket.grantRole(STAFF_ROLE, staffAccount);

        Assert.ok(blockTicket.hasRole(ORGANIZER_ROLE, address(organizer)), "Organizer harus punya ORGANIZER_ROLE");
        Assert.ok(blockTicket.hasRole(STAFF_ROLE, address(staff)), "Staff harus punya STAFF_ROLE");
        Assert.ok(blockTicket.hasRole(ORGANIZER_ROLE, organizerAccount), "account-1 harus punya ORGANIZER_ROLE");
        Assert.ok(blockTicket.hasRole(STAFF_ROLE, staffAccount), "account-2 harus punya STAFF_ROLE");
        Assert.ok(!blockTicket.hasRole(ORGANIZER_ROLE, address(attendee)), "Attendee tidak boleh punya role");
    }

    /// #sender: account-0
    function testAdminRevokeRole() public {
        blockTicket.grantRole(STAFF_ROLE, attendeeAccount);
        Assert.ok(blockTicket.hasRole(STAFF_ROLE, attendeeAccount), "account-3 sempat punya STAFF_ROLE");

        blockTicket.revokeRole(STAFF_ROLE, attendeeAccount);
        Assert.ok(!blockTicket.hasRole(STAFF_ROLE, attendeeAccount), "STAFF_ROLE account-3 harus dicabut");
    }

    // ==================================================================
    // 2. Pembuatan acara oleh Organizer
    // ==================================================================

    /// #sender: account-1
    function testOrganizerCreateEvent() public {
        Assert.equal(msg.sender, organizerAccount, "Harus dipanggil account-1");

        eventId = organizer.createEvent(TICKET_PRICE, MAX_TICKETS);
        Assert.equal(eventId, uint256(1), "eventId pertama harus 1");

        BlockTicket.Event memory evt = blockTicket.getEventDetails(eventId);
        Assert.equal(evt.organizer, address(organizer), "Organizer tersimpan salah");
        Assert.equal(evt.ticketPrice, TICKET_PRICE, "Harga tiket salah");
        Assert.equal(evt.maxTickets, MAX_TICKETS, "Max tiket salah");
        Assert.equal(evt.ticketsSold, uint256(0), "ticketsSold awal harus 0");
        Assert.ok(evt.isActive, "Event baru harus aktif");
    }

    // ==================================================================
    // 3. Pembelian tiket oleh Attendee & validasi kepemilikan
    // ==================================================================

    /// #sender: account-3
    /// #value: 10000000000000000
    function testAttendeeBuyTicket() public payable {
        Assert.equal(msg.sender, attendeeAccount, "Harus dipanggil account-3");
        Assert.equal(msg.value, TICKET_PRICE, "msg.value harus sama dengan harga tiket");

        ticketId = attendee.buyTicket{value: TICKET_PRICE}(eventId);
        Assert.equal(ticketId, uint256(1), "ticketId pertama harus 1");

        BlockTicket.Ticket memory ticket = blockTicket.getTicket(ticketId);
        Assert.equal(ticket.owner, address(attendee), "Pemilik tiket harus attendee");
        Assert.equal(ticket.eventId, eventId, "eventId tiket salah");
        Assert.ok(!ticket.isCheckedIn, "Tiket baru belum check-in");

        Assert.equal(blockTicket.getTicketsByOwner(address(attendee)).length, uint256(1), "Attendee harus punya 1 tiket");
        Assert.equal(blockTicket.getEventDetails(eventId).fundsBalance, TICKET_PRICE, "fundsBalance harus = harga tiket");
    }

    // ==================================================================
    // 4. Verifikasi & check-in tiket oleh Staff
    // ==================================================================

    /// #sender: account-2
    function testStaffVerifyAndCheckIn() public {
        Assert.equal(msg.sender, staffAccount, "Harus dipanggil account-2");
        Assert.ok(blockTicket.isTicketValid(ticketId), "Tiket harus valid sebelum check-in");

        staff.checkInTicket(ticketId);

        Assert.ok(blockTicket.getTicket(ticketId).isCheckedIn, "Tiket harus berstatus check-in");
        Assert.ok(!blockTicket.isTicketValid(ticketId), "Tiket check-in tidak valid lagi");
    }

    /// #sender: account-1
    function testOrganizerWithdrawFunds() public {
        organizer.withdrawFunds(eventId);

        Assert.equal(address(organizer).balance, TICKET_PRICE, "Organizer harus menerima dana");
        Assert.equal(blockTicket.getEventDetails(eventId).fundsBalance, uint256(0), "fundsBalance harus 0");
    }

    // ==================================================================
    // 5. Pengujian keamanan / negatif (try/catch)
    // ==================================================================

    /// #sender: account-2
    function testDoubleCheckInFails() public {
        try staff.checkInTicket(ticketId) {
            _fail("Double check-in seharusnya gagal");
        } catch Error(string memory reason) {
            _expectReason(reason, "Ticket already checked in");
        } catch {
            _fail("Error tak terduga");
        }
    }

    /// #sender: account-2
    function testCheckInInvalidTicketFails() public {
        try staff.checkInTicket(999) {
            _fail("Tiket tidak ada seharusnya gagal");
        } catch Error(string memory reason) {
            _expectReason(reason, "Ticket does not exist");
        } catch {
            _fail("Error tak terduga");
        }
    }

    /// #sender: account-3
    /// #value: 10000000000000000
    function testBuyWithInsufficientEthFails() public payable {
        try attendee.buyTicket{value: TICKET_PRICE - 1}(eventId) {
            _fail("Pembelian dengan ETH kurang seharusnya gagal");
        } catch Error(string memory reason) {
            _expectReason(reason, "Incorrect ETH amount");
        } catch {
            _fail("Error tak terduga");
        }
    }

    /// #sender: account-3
    function testCreateEventWithoutRoleFails() public {
        try outsider.createEvent(TICKET_PRICE, MAX_TICKETS) {
            _fail("createEvent tanpa ORGANIZER_ROLE seharusnya gagal");
        } catch (bytes memory reason) {
            _expectAccessDenied(reason);
        }
    }

    /// #sender: account-3
    function testCheckInWithoutRoleFails() public {
        try attendee.checkInTicket(ticketId) {
            _fail("checkInTicket tanpa STAFF_ROLE seharusnya gagal");
        } catch (bytes memory reason) {
            _expectAccessDenied(reason);
        }
    }

    /// #sender: account-3
    function testGrantRoleWithoutAdminFails() public {
        try outsider.grantRole(ORGANIZER_ROLE, address(outsider)) {
            _fail("grantRole tanpa admin seharusnya gagal");
        } catch (bytes memory reason) {
            _expectAccessDenied(reason);
        }
    }

    /// #sender: account-1
    function testWithdrawByOtherOrganizerFails() public {
        try otherOrganizer.withdrawFunds(eventId) {
            _fail("Organizer lain seharusnya tidak bisa withdraw");
        } catch Error(string memory reason) {
            _expectReason(reason, "Not the event organizer");
        } catch {
            _fail("Error tak terduga");
        }
    }

    /// #sender: account-3
    /// #value: 10000000000000000
    function testBuyInactiveEventFails() public payable {
        organizer.setEventActive(eventId, false);

        try attendee.buyTicket{value: TICKET_PRICE}(eventId) {
            _fail("Pembelian di event nonaktif seharusnya gagal");
        } catch Error(string memory reason) {
            _expectReason(reason, "Event is not active");
        } catch {
            _fail("Error tak terduga");
        }

        organizer.setEventActive(eventId, true);
    }

    /// #sender: account-3
    /// #value: 20000000000000000
    function testBuySoldOutEventFails() public payable {
        uint256 smallEventId = organizer.createEvent(TICKET_PRICE, 1);
        attendee.buyTicket{value: TICKET_PRICE}(smallEventId);

        try attendee.buyTicket{value: TICKET_PRICE}(smallEventId) {
            _fail("Pembelian di event sold out seharusnya gagal");
        } catch Error(string memory reason) {
            _expectReason(reason, "Event sold out");
        } catch {
            _fail("Error tak terduga");
        }
    }

    // ==================================================================
    // Helper (private, tidak dijalankan sebagai test)
    // ==================================================================

    function _fail(string memory message) private {
        Assert.ok(false, message);
    }

    function _expectReason(string memory reason, string memory expected) private {
        Assert.equal(reason, expected, "Alasan revert tidak sesuai");
    }

    function _expectAccessDenied(bytes memory reason) private {
        bool isAccessControlError = reason.length >= 4
            && bytes4(reason) == IAccessControl.AccessControlUnauthorizedAccount.selector;
        Assert.ok(isAccessControlError, "Harus revert AccessControlUnauthorizedAccount");
    }
}
