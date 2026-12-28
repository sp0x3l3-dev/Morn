package app.morn.client;

import java.io.*;
import java.util.*;
import static app.morn.client.EmoteMotion.*;

/** The launcher and companion use the same immutable offer table. */
final class EmoteShop {
    record Offer(int id,String name,int price,String category,String description) {}
    static final int BASE=1000, FREE=8;
    static final Offer[] OFFERS=load();
    private static Offer[] load(){
        try(var in=Morn.resource("emote-shop.json")){
            var offers=Morn.JSON.fromJson(in,Offer[].class);
            if(offers.length>30 || FREE+offers.length!=CLIPS.length)throw new IllegalStateException("Invalid emote shop size");
            for(int i=0;i<offers.length;i++){
                var offer=offers[i];
                if(offer.id()!=BASE+FREE+i || offer.price()<=0 || !offer.name().equals(CLIPS[FREE+i].name()))
                    throw new IllegalStateException("Invalid emote shop offer");
            }
            return offers;
        }catch(IOException e){throw new UncheckedIOException(e);}
    }
    static int index(Clip clip){
        for(int i=0;i<CLIPS.length;i++)if(CLIPS[i]==clip)return i;
        return -1;
    }
    static int price(Clip clip){
        int i=index(clip);
        return i>=FREE?OFFERS[i-FREE].price():0;
    }
    static boolean owns(Clip clip,int unlocks){
        int i=index(clip);
        return i>=0 && (i<FREE || (unlocks & (1<<(i-FREE)))!=0);
    }
    static boolean owns(Clip clip){
        return Morn.wallet!=null && owns(clip,Morn.wallet.emoteUnlocks);
    }
}
