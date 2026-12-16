local at={} for s in string.gmatch(os.getenv("PEEK_AT"),"[^;]+") do local fr,addr=s:match("(%d+):(%x+)"); at[#at+1]={tonumber(fr),tonumber(addr,16)} end
local f=0; local sp=manager.machine.devices[":maincpu"].spaces["program"]; local mx=0
for _,p in ipairs(at) do if p[1]>mx then mx=p[1] end end
emu.register_frame_done(function()
  f=f+1
  for _,p in ipairs(at) do if p[1]==f then local s="" for k=0,0x2f do s=s..string.format("%02x",sp:read_u8(p[2]+k)) end print(string.format("PEEK f%d %x: %s",f,p[2],s)) end end
  if f>=mx then manager.machine:exit() end
end)
