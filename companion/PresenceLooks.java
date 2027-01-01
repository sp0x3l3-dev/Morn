package app.morn.client;

import java.util.*;
import java.util.regex.Pattern;

// Shared by the dedicated relay and client. No filenames, textures, or arbitrary model data.
final class PresenceLooks {
    static final int LIMIT=256;
    private static final UUID OWNER=UUID.fromString("3394d324-e640-4501-8768-65da3bba284e");
    private static final Pattern PUBLIC=Pattern.compile(
        "b(?:[0-9]|1[0-3]|36|42|50|58|66|74|82)|vidav-cat|shop-[a-z0-9-]{1,24}"+
        "|(?:pet-)?[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}");
    static boolean allowed(UUID id,String key){
        return PUBLIC.matcher(key).matches() || ("b37".equals(key)&&OWNER.equals(id));
    }
    static boolean valid(UUID id,String gear){
        if(gear.isEmpty())return true;
        if(gear.length()>LIMIT)return false;
        String[] keys=gear.split(",",-1);
        if(keys.length>9)return false;
        Set<String> unique=new HashSet<>();
        for(String key:keys)if(!allowed(id,key)||!unique.add(key))return false;
        return true;
    }
}
