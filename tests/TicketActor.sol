// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "../contracts/BlockTicket.sol";

/**
 * @dev Helper untuk BlockTicket_test.sol (bukan file test, jangan dijalankan sendiri).
 *      Di Remix unit testing, semua panggilan dari test contract ke BlockTicket memakai
 *      msg.sender = alamat test contract. Anotasi #sender hanya mengatur siapa yang memanggil
 *      fungsi test, bukan siapa yang memanggil BlockTicket. TicketActor memberi setiap peran
 *      (Organizer, Staff, Attendee, Outsider) alamatnya sendiri.
 *      File ini sengaja dipisah karena remix-tests menjalankan SEMUA fungsi public dari
 *      setiap contract yang ada di file *_test.sol sebagai test case.
 */
contract TicketActor {
    BlockTicket public immutable blockTicket;

    constructor(BlockTicket _blockTicket) {
        blockTicket = _blockTicket;
    }

    receive() external payable {}

    function createEvent(uint256 ticketPrice, uint256 maxTickets) external returns (uint256) {
        return blockTicket.createEvent(ticketPrice, maxTickets);
    }

    function setEventActive(uint256 eventId, bool active) external {
        blockTicket.setEventActive(eventId, active);
    }

    function buyTicket(uint256 eventId) external payable returns (uint256) {
        return blockTicket.buyTicket{value: msg.value}(eventId);
    }

    function checkInTicket(uint256 ticketId) external {
        blockTicket.checkInTicket(ticketId);
    }

    function withdrawFunds(uint256 eventId) external {
        blockTicket.withdrawFunds(eventId);
    }

    function grantRole(bytes32 role, address account) external {
        blockTicket.grantRole(role, account);
    }
}
