local at={} local mx=0 for s in string.gmatch(os.getenv("SNAP_AT"),"[^,]+") do local v=tonumber(s); at[v]=true; if v>mx then mx=v end end
local f=0
local share=os.getenv("DUMP_SHARE")
emu.register_frame_done(function()
  f=f+1
  if at[f] then manager.machine.video:snapshot()
    if share then local sh=manager.machine.memory.shares[share]; local o=io.open(string.format("%s/%s-%d.bin",os.getenv("DUMP_DIR"),share:gsub(":",""),f),"wb"); for a=0,sh.size-1 do o:write(string.char(sh:read_u8(a))) end; o:close() end
  end
  if f>=mx then manager.machine:exit() end
end)
