local at=tonumber(os.getenv("PAL_AT")); local f=0
local base=tonumber(os.getenv("PAL_BASE")); local n=tonumber(os.getenv("PAL_N") or "16")
emu.register_frame_done(function()
  f=f+1
  if f==at then
    local ok,err=pcall(function()
      for tag,dev in pairs(manager.machine.palettes) do
        print("DEV "..tag)
        local s=""
        for i=base,base+n-1 do local c=dev:pen_color(i); s=s..string.format("%06x ",c & 0xffffff) end
        print("PAL "..s)
      end
    end)
    if not ok then print("ERR "..tostring(err)) end
    manager.machine:exit()
  end
end)
