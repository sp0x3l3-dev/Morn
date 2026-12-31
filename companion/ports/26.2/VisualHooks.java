package app.morn.hooks;

import app.morn.client.Style;
import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import net.minecraft.world.level.biome.Biome;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Apply the palette before colour blending. No shader replacement or extra pass.
@Mixin(value=Biome.class,remap=false)
abstract class LandscapeMixin {
    @ModifyReturnValue(method={"getGrassColor","getFoliageColor","getDryFoliageColor"},at=@At("RETURN"))
    private int morn$plants(int original){return Style.terrain(original,false);}
    @ModifyReturnValue(method="getWaterColor",at=@At("RETURN"))
    private int morn$water(int original){return Style.terrain(original,true);}
}

// The final return follows the normal sky pass. Other dimensions return early.
@Mixin(value=net.minecraft.client.renderer.SkyRenderer.class,remap=false)
abstract class SkyMixin {
    @Inject(method="extractRenderState",at=@At("TAIL"))
    private void morn$sky(net.minecraft.client.multiplayer.ClientLevel world,float partialTick,
                          net.minecraft.client.Camera camera,net.minecraft.client.renderer.state.level.SkyRenderState sky,
                          CallbackInfo ci){
        int original=sky.skyColor;
        var toned=Style.sky(new org.joml.Vector3f(((original>>16)&255)/255f,((original>>8)&255)/255f,(original&255)/255f));
        sky.skyColor=(original&0xff000000)|(Math.round(toned.x()*255)<<16)|(Math.round(toned.y()*255)<<8)|Math.round(toned.z()*255);
    }
}
