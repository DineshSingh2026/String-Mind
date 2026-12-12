## Moderate: play to win

There is no luck after the blocker shards and first player are set.

### Priority order
1. Win now, by drop (`winning_drops`) or by a pop that completes your line.
2. Block the next side's immediate wins. Also check their **pop** wins: `opponent_threats` lists drops only.
3. Remove any move that gives the next player a win: for each candidate, apply it and test their drops and pops.
4. Make a **double threat**: two separate columns that would each win next turn.
5. Make an open three whose empty cell is not playable yet and sits where the opponent will be forced to fill under it.
6. Otherwise take the cell that belongs to the most open windows (a window is any 4-cell line with no blocker and no rival disc).

### Cell value
On the empty 7x6 board a centre-area cell belongs to up to 13 lines, a corner to 3. Early moves should be central; a shard next to a region removes lines, so shift your weight to the other side.

### Threat shapes to hunt
- Three in a row with both ends open and reachable: usually decisive.
- Two threats in the same column, one directly above the other: when the lower one is blocked, the upper one becomes playable for you.
- A diagonal plus horizontal sharing one disc.

### Do not waste threats
A threat on a not-yet-playable cell is stronger than one the opponent can block at once. Do not fill under your own threat; make them do it.

### Pops
You have 3 pops in 1v1 and 2 in the other modes, and a pop is your whole turn. Use one to:
- break a rival line or pre-built threat that goes through that column;
- bring your higher disc down onto a winning row;
- gain a tempo when every drop would hand the opponent a cell.
A pop that does none of these is usually a lost move. Keep at least one for the endgame.

### 2v2 and 4 players
In 2v2 both partners' discs count together and turns alternate sides, so you may set up a cell your partner takes after the opponent moves. You can pop a partner's floor disc.
In free for all, only the next player can act before others, but a threat you leave for the third player may still be missed by the next one. Block threats of the next player first. When a pop completes several rival lines, the first rival in turn order wins.

### End of the game
Plan on winning by four in a row. If nobody can move, the open-three count is compared, but a completely full tower has no empty cells to count, so expect a draw. When you cannot win, spend moves on blocking.

### Quick candidate test
For each legal move: (1) does it win; (2) after it, can the next player win by drop or pop; (3) does it remove a rival's winning column; (4) how many winning columns do you then have. Reject on (2), then rank by (4), (3) and cell value.
