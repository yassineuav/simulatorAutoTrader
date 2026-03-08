# Simple global state for now. In production, use DB/Redis.
BOT_STATE = {
    "is_running": False,
    "active_thread": None,
    "config": {},
    "open_positions": {}
}
