local f=0
emu.register_frame_done(function() f=f+1; if f==2 then for k,v in pairs(manager.machine.memory.shares) do print(k,string.format("%x",v.size)) end manager.machine:exit() end end)
