local done=false
emu.register_frame_done(function()
  if done then return end; done=true
  local cpu=manager.machine.devices[":maincpu"]
  local sp=cpu.spaces["opcodes"] or cpu.spaces["program"]
  local f=io.open("/tmp/fx/"..emu.romname().."-main-ops.bin","wb")
  for a=0,0x3fffe,2 do local w=sp:read_u16(a); f:write(string.char((w>>8)&255, w&255)) end
  f:close()
  local sp2=cpu.spaces["program"]
  local f2=io.open("/tmp/fx/"..emu.romname().."-main-data.bin","wb")
  for a=0,0x3fffe,2 do local w=sp2:read_u16(a); f2:write(string.char((w>>8)&255, w&255)) end
  f2:close()
  manager.machine:exit()
end)
