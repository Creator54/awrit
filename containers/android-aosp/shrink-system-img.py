#!/usr/bin/env python3
"""Cut the unused tail off an Android emulator system.img.

The stock image is a GPT disk (vbmeta + super) whose dynamic-partition table (super) is about 3x larger than the
partitions inside it; the rest is zeros. Rewrites the GPT and the super metadata for the smaller size and truncates.
Leaves the file untouched unless the layout is the expected one and everything it removes is zero.
Usage: shrink-system-img.py system.img
"""
import hashlib
import struct
import sys
import zlib

SECTOR = 512
MIB = 1 << 20
LP_GEOMETRY_MAGIC = 0x616C4467
LP_METADATA_MAGIC = 0x414C5030
LP_METADATA_OFFSETS = (12288, 77824, 143360, 208896)  # 4 KiB geometry x2, then 2 slots x (primary, backup), 64 KiB each


def fail(msg):
    print(f"shrink-system-img: {msg}; leaving the image as is", file=sys.stderr)
    sys.exit(0)


def read_gpt(f):
    f.seek(SECTOR)
    hdr = bytearray(f.read(92))
    if hdr[:8] != b"EFI PART":
        fail("no GPT")
    my_lba, alt_lba, first, last = struct.unpack_from("<QQQQ", hdr, 24)
    entries_lba, count, size = struct.unpack_from("<QII", hdr, 72)
    f.seek(entries_lba * SECTOR)
    entries = bytearray(f.read(count * size))
    return hdr, entries, count, size, first


def main(path):
    with open(path, "r+b") as f:
        hdr, entries, count, esize, first_usable = read_gpt(f)
        parts = [i for i in range(count) if entries[i * esize : i * esize + 16] != bytes(16)]
        if len(parts) != 2:
            fail("expected 2 partitions (vbmeta, super)")
        sup = max(parts, key=lambda i: struct.unpack_from("<Q", entries, i * esize + 32)[0])
        s_lba, e_lba = struct.unpack_from("<QQ", entries, sup * esize + 32)
        base = s_lba * SECTOR
        f.seek(base + 4096)
        if struct.unpack("<I", f.read(4))[0] != LP_GEOMETRY_MAGIC:
            fail("super has no dynamic-partition geometry")

        # Read the 4 metadata copies; find where the last partition extent ends.
        copies = []
        end_sector = 0
        for off in LP_METADATA_OFFSETS:
            f.seek(base + off)
            head = bytearray(f.read(128))
            magic, major, _minor, hsize = struct.unpack_from("<IHHI", head, 0)
            if magic != LP_METADATA_MAGIC or major != 10 or hsize != 128:
                fail("unexpected super metadata")
            tsize = struct.unpack_from("<I", head, 44)[0]
            tables = bytearray(f.read(tsize))
            ext_off, ext_n, ext_sz = struct.unpack_from("<III", head, 92)
            bd_off, bd_n, bd_sz = struct.unpack_from("<III", head, 116)
            if bd_n != 1 or bd_sz != 64:
                fail("expected one block device in super")
            for i in range(ext_n):
                n, ttype, tdata = struct.unpack_from("<QIQ", tables, ext_off + i * ext_sz)
                if ttype == 0:  # linear
                    end_sector = max(end_sector, tdata + n)
            copies.append((off, head, tables, bd_off))
        if not end_sector:
            fail("no extents")

        new_super = -(-end_sector * SECTOR // MIB) * MIB
        old_super = (e_lba - s_lba + 1) * SECTOR
        if new_super >= old_super:
            fail("nothing to cut")
        new_end_lba = s_lba + new_super // SECTOR - 1

        # Everything that gets cut must be zeros.
        f.seek(base + new_super)
        left = old_super - new_super
        while left > 0:
            chunk = f.read(min(left, 8 * MIB))
            if not chunk:
                break
            if chunk.count(0) != len(chunk):
                fail("the part to cut is not empty")
            left -= len(chunk)

        # Super metadata: one block device whose size is the partition size.
        for off, head, tables, bd_off in copies:
            struct.pack_into("<Q", tables, bd_off + 16, new_super)
            struct.pack_into("<32s", head, 12, b"")
            struct.pack_into("<32s", head, 48, hashlib.sha256(tables).digest())
            struct.pack_into("<32s", head, 12, hashlib.sha256(bytes(head)).digest())
            f.seek(base + off)
            f.write(bytes(head) + bytes(tables))

        # GPT: new partition end, smaller disk, backup header and entries at the new end.
        total = new_end_lba + 1 + 2048
        entries_sectors = count * esize // SECTOR
        last_usable = total - 1 - entries_sectors - 1
        struct.pack_into("<Q", entries, sup * esize + 40, new_end_lba)
        entries_crc = zlib.crc32(bytes(entries)) & 0xFFFFFFFF
        f.truncate(total * SECTOR)

        def write_header(lba, other, entries_lba):
            h = bytearray(hdr)
            struct.pack_into("<I", h, 16, 0)
            struct.pack_into("<QQQQ", h, 24, lba, other, first_usable, last_usable)
            struct.pack_into("<Q", h, 72, entries_lba)
            struct.pack_into("<I", h, 88, entries_crc)
            struct.pack_into("<I", h, 16, zlib.crc32(bytes(h)) & 0xFFFFFFFF)
            f.seek(lba * SECTOR)
            f.write(bytes(h).ljust(SECTOR, b"\0"))

        write_header(1, total - 1, 2)
        f.seek(2 * SECTOR)
        f.write(bytes(entries))
        backup_entries = total - 1 - entries_sectors
        f.seek(backup_entries * SECTOR)
        f.write(bytes(entries))
        write_header(total - 1, 1, backup_entries)
    print(f"shrink-system-img: {old_super >> 20} MiB -> {new_super >> 20} MiB super partition")


if __name__ == "__main__":
    main(sys.argv[1])
