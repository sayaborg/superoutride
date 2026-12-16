local f=0
emu.register_frame_done(function() f=f+1; if f==2 then for k,v in pairs(manager.machine.devices) do if v.spaces and v.spaces["program"] then print(k) end end for k,v in pairs(manager.machine.palettes) do print("pal",k,v.entries) end manager.machine:exit() end end)
