package app.morn.client;

import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.world.item.Items;

// Render only the local player's Morn design. Equipment, durability and flight
// remain entirely under the game's control.
public final class CapeWings {
    static boolean equipped(AvatarRenderState state){
        return state.chestEquipment.is(Items.ELYTRA);
    }

    public static boolean submit(PoseStack stack,SubmitNodeCollector collector,int light,AvatarRenderState state){
        if(Morn.wallet==null || state.isInvisible || state.isSpectator || state.skin==null || !equipped(state))
            return false;
        var player=Minecraft.getInstance().player;
        if(player==null)return false;
        var cloak=SharedCosmetics.cloak(state);
        if(cloak==null)return false;

        float[] cloth=cloak.boxes()[0];
        int rgb=(int)cloth[6], print=(int)cloth[8], frames=print<5?1:16;
        float frame=CapeMotion.frame(state.ageInTicks,frames);
        int moon=cloak.moonGlow()?SharedCosmetics.cloakAlpha(state):0;
        boolean full=cloak.moonGlow()&&SharedCosmetics.fullPrint(state);
        int printLight=full?0xf000f0:light;
        boolean foil=state.chestEquipment.hasFoil();
        float shimmer=Morn.wallet.instantMotion?0:state.ageInTicks*.14f;
        // Each half gets the whole print, so lettering and asymmetric logos
        // stay legible. Both wings use the same frame and the same moon sample.
        for(int side=-1;side<=1;side+=2){
            stack.pushPose();
            try {
                Locker.wingPose(stack,state,side);
                var wing=new WingMesh(side,state.elytraRotZ);
                collector.submitCustomGeometry(stack,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                    var blocks=new Locker.Blocks(pose,v,light);
                    wing.shell(blocks,rgb,Attachments.shade(rgb,-.28f));
                });
                if(cloak==SharedCosmetics.VIDAV)collector.submitCustomGeometry(stack,(full?RenderTypes.entityTranslucentEmissive(SharedCosmetics.VIDAV_PRINT):RenderTypes.entityCutout(SharedCosmetics.VIDAV_PRINT)),
                    (pose,v)->wing.print(new Locker.Blocks(pose,v,printLight),0,1,.008f));
                else if(print>=0)collector.submitCustomGeometry(stack,(full?RenderTypes.entityTranslucentEmissive(Catalog.PRINTS[print]):RenderTypes.entityCutout(Catalog.PRINTS[print])),
                    (pose,v)->wing.print(new Locker.Blocks(pose,v,printLight),frame,frames,.008f));
                // 26.3 no longer provides the old standalone armor glint layer.
                // Use one soft travelling highlight across all supported versions.
                if(foil)collector.submitCustomGeometry(stack,RenderTypes.entityTranslucentEmissive(Attachments.WHITE),
                    (pose,v)->wing.print((x,y,z,nx,ny,nz,rgb0,u,t)->{
                        int alpha=24+Math.round(20*(float)Math.cos(shimmer+x*.28f+y*.31f));
                        new Locker.Blocks(pose,v,0xf000f0,alpha).vertex(x,y,z,nx,ny,nz,0xb080ff,u,t);
                    },0,1,.014f));
                if(print==16)collector.submitCustomGeometry(stack,RenderTypes.entityTranslucentEmissive(Catalog.PRINTS[17]),
                    (pose,v)->wing.print(new Locker.Blocks(pose,v,0xf000f0),frame,frames,.021f));
                if(moon>0)collector.submitCustomGeometry(stack,RenderTypes.entityTranslucentEmissive(cloak==SharedCosmetics.VIDAV?SharedCosmetics.VIDAV_GLOW:Catalog.VIDAV_MOON),
                    (pose,v)->wing.print(new Locker.Blocks(pose,v,0xf000f0,moon),0,1,.021f));
            } finally {
                stack.popPose();
            }
        }
        return true;
    }
}
