-- env: SCAN_FROM, SCAN_TO (hex), SCAN_CANDS file with hex values, SCAN_FRAMES, SCAN_OUT
local from=tonumber(os.getenv("SCAN_FROM"),16); local to=tonumber(os.getenv("SCAN_TO"),16)
local cands={}; for l in io.lines(os.getenv("SCAN_CANDS")) do cands[tonumber(l,16)]=true end
local total=tonumber(os.getenv("SCAN_FRAMES")); local out=io.open(os.getenv("SCAN_OUT"),"w")
local snapevery=tonumber(os.getenv("SNAP_EVERY") or "0")
local f=0; local seen={}
local cpu=manager.machine.devices[os.getenv("SCAN_CPU") or ":maincpu"]; local sp=cpu.spaces["program"]
emu.register_frame_done(function()
  f=f+1
  if f%2==0 then
    for a=from,to-4,2 do
      local v=sp:read_u32(a)
      if cands[v] then
        local key=string.format("%x@%x",v,a)
        local r=sp:read_u32(a-0x18)
        if not seen[key] then seen[key]=0 end
        seen[key]=seen[key]+1
        if seen[key]==1 then out:write(string.format("f%d val %x at %x r(-18)=%x\n",f,v,a,r)); out:flush() end
      end
    end
  end
  if snapevery>0 and (f%snapevery==0 or (os.getenv("SNAP_AT") and string.find(","..os.getenv("SNAP_AT")..",", ","..f..",",1,true))) then manager.machine.video:snapshot() end
  if f>=total then out:close(); manager.machine:exit() end
end)
