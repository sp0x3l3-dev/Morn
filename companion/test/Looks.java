package app.morn.client;

import java.util.UUID;

public class Looks {
    public static void main(String[] args){
        UUID id=UUID.randomUUID();
        UUID owner=UUID.fromString("3394d324-e640-4501-8768-65da3bba284e");
        String live="ff13ad04-d275-562d-9831-416b09745f2b";
        for(String good:new String[]{"","b0,b36,vidav-cat",live,"pet-"+live,"shop-frost"})
            if(!PresenceLooks.valid(id,good))throw new AssertionError(good);
        for(String bad:new String[]{"b37","b38","b0,b0","b1,","b0,,b2",id.toString(),"pet-"+id,
                "https://example.com","../file","b1,b2,b3,b4,b5,b6,b7,b8,b9,b0","a".repeat(257)})
            if(PresenceLooks.valid(id,bad))throw new AssertionError(bad);
        if(!PresenceLooks.valid(owner,"b37"))throw new AssertionError("owner banner");
    }
}
