# Examples and acceptance

“Draw data from DRAM via DMA to L1 memory” and “Vẽ dữ liệu từ DRAM qua bộ DMA đến bộ nhớ L1” describe the same graph.

```json
{"version":2,"id":"read-path","title":"Read path","family":"data-flow","architecture":{"id":"demo","scope":"input","level":"block"},"components":[{"type":"dram"},{"type":"dma"},{"type":"l1-sram"}],"relationships":[{"from":"dram","to":"dma"},{"from":"dma","to":"l1-sram"}]}
```

For a model, preserve layer order, verified shapes, repeated blocks and skip connections. For hardware, separate blocks, physical links and data directions. For SRAM maps show byte ranges. For padding, verify ceiling division on each axis.

Check that both profiles have identical IDs, labels, facts and endpoints. Verify native text and shape selection, bindings after movement, save, reopen, patch by ID and export. Include any open assumptions and observed issues.
