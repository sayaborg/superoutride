-- generic: scan words in [FROM,TO) of CPU space every 2 frames; for each word w whose (w & MASK) is a candidate, count by (offset % STRIDE, code)
local from=tonumber(os.getenv("FROM"),16); local to=tonumber(os.getenv("TO"),16)
local mask=tonumber(os.getenv("MASK"),16); local stride=tonumber(os.getenv("STRIDE"))
local cands={}; for l in io.lines(os.getenv("CANDS")) do cands[tonumber(l,16)]=true end
local total=tonumber(os.getenv("FRAMES")); local out=io.open(os.getenv("OUT"),"w")
local sp=nil
if os.getenv("SHARE") then sp=manager.machine.memory.shares[os.getenv("SHARE")] else sp=manager.machine.devices[os.getenv("CPU") or ":maincpu"].spaces["program"] end
local f=0; local cnt={}; local first={}
emu.register_frame_done(function()
  f=f+1
  if f%3==0 then
    for a=from,to-2,2 do
      local w=sp:read_u16(a); local c=w & mask
      if cands[c] then local k=string.format("%d %x",(a-from)%stride,c); cnt[k]=(cnt[k] or 0)+1; if not first[k] then first[k]=f end end
    end
  end
  if f>=total then for k,v in pairs(cnt) do out:write(k.." "..v.." first "..first[k].."\n") end; out:close(); manager.machine:exit() end
end)
