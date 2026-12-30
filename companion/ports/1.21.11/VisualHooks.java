package app.morn.hooks;

import app.morn.client.Style;
import com.llamalad7.mixinextras.injector.ModifyReturnValue;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.mojang.blaze3d.pipeline.RenderPipeline;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.resources.Identifier;
import net.minecraft.world.level.biome.Biome;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

// Apply the palette before colour blending. No shader replacement or extra pass.
@Mixin(value=Biome.class)
abstract class LandscapeMixin {
    @ModifyReturnValue(method={"getGrassColor","getFoliageColor","getDryFoliageColor"},at=@At("RETURN"))
    private int morn$plants(int original){return Style.terrain(original,false);}
    @ModifyReturnValue(method="getWaterColor",at=@At("RETURN"))
    private int morn$water(int original){return Style.terrain(original,true);}
}
@Mixin(value=AbstractButton.class)
abstract class ButtonMixin {
    @Unique private Style.Ease morn$hover;
    @Inject(method="renderDefaultSprite",at=@At("HEAD"),cancellable=true)
    private void morn$button(GuiGraphics g,CallbackInfo ci){
        if(morn$hover==null)morn$hover=new Style.Ease();
        if(Style.button((AbstractButton)(Object)this,g,morn$hover))ci.cancel();
    }
}
@Mixin(value=Gui.class)
abstract class HudMixin {
    @Unique private final Style.Ease morn$slot=new Style.Ease();
    @WrapOperation(method="renderItemHotbar",at=@At(value="INVOKE",
      target="Lnet/minecraft/client/gui/GuiGraphics;blitSprite(Lcom/mojang/blaze3d/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIII)V"))
    private void morn$bar(GuiGraphics gui,RenderPipeline pipeline,Identifier sprite,
                           int x,int y,int w,int h,Operation<Void> original){
        if(sprite.getNamespace().equals("minecraft")){
            if(!Style.classic && sprite.getPath().equals("hud/hotbar") && w==182 && h==22){
                Style.bar(gui,x,y);
                return;
            }
            if(sprite.getPath().equals("hud/hotbar_selection") && w==24 && h==23){
                // Only the marker moves. Keep item selection and attacks on the original tick.
                int mid=gui.guiWidth()/2;
                x=mid+Math.round(morn$slot.follow(x-mid,28));
                if(!Style.classic){
                    Style.selection(gui,x,y);
                    return;
                }
            }
        }
        original.call(gui,pipeline,sprite,x,y,w,h);
    }
}

// The final return follows the normal sky pass. Other dimensions return early.
@Mixin(value=net.minecraft.client.renderer.SkyRenderer.class)
abstract class SkyMixin {
    @Inject(method="extractRenderState",at=@At("TAIL"))
    private void morn$sky(net.minecraft.client.multiplayer.ClientLevel world,float partialTick,
                          net.minecraft.client.Camera camera,net.minecraft.client.renderer.state.SkyRenderState sky,
                          CallbackInfo ci){
        int c=sky.skyColor;
        var v=Style.sky(new org.joml.Vector3f(((c>>16)&255)/255f,((c>>8)&255)/255f,(c&255)/255f));
        sky.skyColor=(c&0xff000000)|(Math.round(v.x()*255)<<16)|(Math.round(v.y()*255)<<8)|Math.round(v.z()*255);
    }
}
