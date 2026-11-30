# Problem Statement – Group 3 (ROMS)

## Team
| Name | Student ID | Starting role |
|------|-----------|---------------|
| Trần Hữu Hà | DE201028 | Reviewer (5th member) |
| Nguyễn Thị Ngọc Ánh | DE200473 | Security & DevOps lead |
| Dương Trong | DE200109 | QA/Test lead |
| Nguyễn Nhật Tân | DE200221 | Tech lead |
| Hồ Quốc Thắng | DE200049 | Product/Spec owner |

> Starting roles were assigned randomly and can be swapped by the team.

## 1. Who is the user?
Staff and guests of a small dine-in restaurant (about 20–40 tables): customers ordering at the table, waiters, kitchen staff, cashiers and the restaurant manager.

## 2. What is their pain?
- At peak hours customers wait for a waiter to bring a paper menu; extra orders placed in several rounds are easily missed or mixed up.
- The kitchen does not know which table to prioritise, and dishes that are out of stock are still accepted, then cancelled.
- Cashiers cannot reconcile the cash drawer per shift, and revenue is not split by shift or staff member.

## 3. Proposed solution
ROMS is a web app where a guest scans a QR code on the table, browses a digital menu and orders in batches. Orders appear on the kitchen screen, the waiter confirms serving, and the cashier closes the bill. The manager maintains the menu and sees what is available.

## 4. Why now / why us?
The team already built a working Spring Boot + React version of ROMS in a previous course (kept in `legacy/`). In this course we rebuild it on the course stack (React, Express, Prisma) with specs, tests and agent workflows, and it can continue into EXE101.

## 5. First guess at the main user flow
1. Manager creates menu items.
2. Guest scans the table QR and opens the menu.
3. Guest sends an order (possibly several batches).
4. Kitchen marks items cooking → ready.
5. Waiter marks items served.
6. Cashier pays the bill and closes the table.

## 6. Risks and open questions
- Rebuilding all legacy features in 9 weeks is not realistic: scope must be cut to the core flow.
- Real-time updates (WebSocket in legacy) may be replaced by polling at first.
- Staff login and roles are deferred; what to protect first?
