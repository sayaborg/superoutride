local f=0; local every=tonumber(os.getenv("SNAP_EVERY")); local total=tonumber(os.getenv("SNAP_TOTAL")); local start=tonumber(os.getenv("SNAP_START") or "0")
emu.register_frame_done(function()
  f=f+1
  if f>=start and f%every==0 then manager.machine.video:snapshot() end
  if f>=total then manager.machine:exit() end
end)
