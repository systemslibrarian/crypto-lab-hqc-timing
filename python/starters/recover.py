def recover(oracle) -> bytes:
    info = oracle.info()
    # oracle.measure(flip_index) returns one synthetic timing sample.
    # Return two bytes encoding 16 support bits in little-endian bit order.
    raise NotImplementedError("recover the exact four-position support")
