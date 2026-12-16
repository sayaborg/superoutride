local f=0
emu.register_frame_done(function() f=f+1; if f==2 then
 for tag,p in pairs(manager.machine.ioport.ports) do for n,fl in pairs(p.fields) do print(tag,n,fl.type, fl.is_analog and "A" or "", fl.minvalue, fl.maxvalue, fl.defvalue) end end
 manager.machine:exit() end end)
