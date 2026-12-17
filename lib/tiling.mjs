export function deriveTiling(logical, tile) {
  const tileGrid = logical.map((length, axis) => Math.ceil(length / tile[axis]));
  const physical = tileGrid.map((tiles, axis) => tiles * tile[axis]);
  const [rows, columns] = physical;
  const [validRows, validColumns] = logical;
  const bottomPadding = rows - validRows;
  const rightPadding = columns - validColumns;
  const regions = [
    { id: "valid", row: 0, column: 0, rows: validRows, columns: validColumns },
    { id: "right", row: 0, column: validColumns, rows: validRows, columns: rightPadding },
    // Full physical width includes the bottom-right intersection exactly once.
    { id: "bottom", row: validRows, column: 0, rows: bottomPadding, columns },
  ].filter((region) => region.rows * region.columns > 0);
  return { logical, tile, physical, tileGrid, totalTiles: tileGrid[0] * tileGrid[1], bottomPadding, rightPadding, regions };
}
