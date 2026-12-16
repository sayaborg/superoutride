local ats={} for s in string.gmatch(os.getenv("PAL_AT"),"[^,]+") do ats[tonumber(s)]=true end
local mx=0 for k in pairs(ats) do if k>mx then mx=k end end
local f=0; local out=io.open(os.getenv("PAL_OUT"),"w")
emu.register_frame_done(function()
  f=f+1
  if ats[f] then
    for tag,dev in pairs(manager.machine.palettes) do
      local s="F"..f.." "..tag
      for i=0,dev.entries-1 do s=s..string.format(" %06x",dev:pen_color(i) & 0xffffff) end
      out:write(s.."\n")
    end
    out:flush()
  end
  if f>=mx then out:close(); manager.machine:exit() end
end)
