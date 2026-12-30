package app.morn.client;

import net.minecraft.client.Minecraft;
import net.minecraft.world.level.Level;

final class WorldTime {
    static long dayTicks(){
        var level=Minecraft.getInstance().level;
        if(level==null || !Level.OVERWORLD.equals(level.dimension()))return 0L;
        return level.getOverworldClockTime();
    }
}
