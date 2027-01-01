package app.morn.client;

import java.util.UUID;

public class Looks {
    public static void main(String[] args){
        var room=new PresenceRoom<Integer>();
        var a=UUID.randomUUID();
        var b=UUID.randomUUID();
        var messages=new java.util.ArrayList<PresenceRoom.Update<Integer>>();
        room.wear(1,a,"b36,b0",0,messages::add);
        room.wear(2,b,"",1,messages::add);
        if(!messages.equals(java.util.List.of(new PresenceRoom.Update<>(2,a,"b36,b0"))))
            throw new AssertionError("late join");
        messages.clear();
        room.wear(1,a,"b1",1,messages::add);
        room.wear(1,a,"b36,b0",10,messages::add);
        room.wear(2,a,"b2",10,messages::add);
        room.wear(2,b,"b37",10,messages::add);
        if(!messages.isEmpty())throw new AssertionError("invalid, fast or duplicate update");
        room.wear(1,a,"b1",10,messages::add);
        room.wear(2,b,"b2",11,messages::add);
        room.wear(1,a,"",12,messages::add);
        room.leave(2,messages::add);
        if(!messages.equals(java.util.List.of(new PresenceRoom.Update<>(2,a,"b1"),
            new PresenceRoom.Update<>(1,b,"b2"),new PresenceRoom.Update<>(2,a,""),
            new PresenceRoom.Update<>(1,b,""))))throw new AssertionError("visibility and disconnect");
        room.clear();
        messages.clear();
        room.wear(3,b,"b4",1,messages::add);
        if(!messages.isEmpty())throw new AssertionError("stale server");
        UUID id=UUID.randomUUID();
        UUID owner=UUID.fromString("3394d324-e640-4501-8768-65da3bba284e");
        String live="ff13ad04-d275-562d-9831-416b09745f2b";
        for(String good:new String[]{"","b0,b36,vidav-cat",live,"pet-"+live})
            if(!PresenceLooks.valid(id,good))throw new AssertionError(good);
        for(String bad:new String[]{"b37","b38","b0,b0","b1,","b0,,b2",id.toString(),"pet-"+id,
                "https://example.com","../file","b1,b2,b3,b4,b5,b6,b7,b8,b9,b0","a".repeat(257)})
            if(PresenceLooks.valid(id,bad))throw new AssertionError(bad);
        if(!PresenceLooks.valid(owner,"b37"))throw new AssertionError("owner banner");
    }
}
