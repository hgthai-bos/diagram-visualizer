# Component catalog

The [live catalog](../skills/engineering-diagrams/references/components.json) is authoritative for each canonical key, label, semantic role, shape and aliases. Follow its semantic name into the [palette](../skills/engineering-diagrams/references/design-tokens.json). A single catalog serves the skill, validation, layout and rendering.

| Category | Choose among |
| --- | --- |
| Host | host-cpu, host-memory |
| Storage | sram, l1-sram, bram, dram, register, circular-buffer, memory-layout |
| Data | tensor, tile, shard, weight |
| Compute | compute, matrix-engine, vector-engine, tensix-core, core-grid |
| Control | control, risc-processor, scheduler, dispatcher, sync-unit, config-unit |
| Movement | noc, noc-router, bus, dma, interconnect, data-mover, packer, unpacker, io |
| Model | attention-block, transformer-block, quantization-block |
| Software | software, api, function |
| Structure and unresolved concepts | hardware-subsystem, group, node, unknown, error |

`L1 memory` and `bộ nhớ L1` select l1-sram. BRAM remains a distinct type. A data mover and a fabric may share color while keeping separate technical identities. Use distinct instance IDs for repeated blocks. The registry must not imply an unverified product topology. Use labels and parameters for capacity, operation and precision.
