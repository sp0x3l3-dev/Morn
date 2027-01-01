package app.morn.client;

import java.util.*;
import java.util.function.Consumer;

// Session-scoped. A blank outfit subscribes a viewer without advertising any gear.
final class PresenceRoom<C> {
    record Update<C>(C recipient,UUID wearer,String gear) {}
    private record Look(UUID wearer,String gear,int tick) {}
    private final Map<C,Look> looks=new HashMap<>();

    void wear(C connection,UUID wearer,String gear,int tick,Consumer<Update<C>> send){
        var before=looks.get(connection);
        if(before!=null && (!before.wearer().equals(wearer)||before.gear().equals(gear)
            || (!gear.isEmpty() && tick-before.tick()<5)))return;
        if(!PresenceLooks.valid(wearer,gear))return;
        looks.put(connection,new Look(wearer,gear,tick));
        for(var entry:looks.entrySet()){
            if(entry.getKey().equals(connection))continue;
            var theirs=entry.getValue();
            if(before!=null||!gear.isEmpty())send.accept(new Update<>(entry.getKey(),wearer,gear));
            if(before==null&&!theirs.gear().isEmpty())
                send.accept(new Update<>(connection,theirs.wearer(),theirs.gear()));
        }
    }
    void leave(C connection,Consumer<Update<C>> send){
        var previous=looks.remove(connection);
        if(previous!=null&&!previous.gear().isEmpty())
            for(C viewer:looks.keySet())send.accept(new Update<>(viewer,previous.wearer(),""));
    }
    void clear(){looks.clear();}
}
