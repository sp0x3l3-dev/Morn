package app.morn.client;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.File;
import javax.imageio.ImageIO;

/** Render the world colour swatches off-screen for visual review. */
public class Palette {
    static Graphics2D canvas;
    static final int WHITE=0xfff7f6ff, GRAY=0xffb1b3c5, PINK=0xffff73a5;
    static void label(String text,int x,int y,int size,int rgb,boolean bold){
        canvas.setFont(new Font("SansSerif",bold?Font.BOLD:Font.PLAIN,size));
        canvas.setColor(new Color(rgb,true));
        canvas.drawString(text,x,y);
    }
    public static void main(String[] args)throws Exception{
        var surface=new BufferedImage(1040,406,BufferedImage.TYPE_INT_ARGB);
        var g=canvas=surface.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING,RenderingHints.VALUE_ANTIALIAS_ON);
        g.setPaint(new GradientPaint(0,0,new Color(0x20202e),1024,540,new Color(0x101018)));g.fillRect(0,0,1040,406);
        var wallet=new Morn.Wallet();
        label("MORN   /   DISPLAY",52,57,18,PINK,true);
        label("COLOUR PREVIEW",704,57,16,GRAY,true);
        label("World colours",52,124,36,WHITE,true);
        String[] names={"Grass","Leaves","Water","Daylight sky"};
        for(int i=0;i<4;i++)label(names[i],246+i*188,174,18,GRAY,false);
        for(int i=0;i<3;i++){
            wallet.colours=i;Style.configure(wallet);
            var sky=Style.sky(new org.joml.Vector3f(.48f,.65f,.98f));
            int skyTint=new Color(sky.x(),sky.y(),sky.z()).getRGB();
            int[] set={Style.terrain(0xff91bd59,false),Style.terrain(0xff65a344,false),Style.terrain(0xff3f76e4,true),skyTint};
            int y=190+i*62;
            label(new String[]{"Vanilla","Fresh","Vivid"}[i],52,y+33,22,WHITE,true);
            if(i==1)label("Default",136,y+32,15,PINK,true);
            for(int n=0;n<4;n++){
                g.setColor(new Color(set[n],true));g.fillRoundRect(244+188*n,y,178,50,16,16);
            }
        }
        g.dispose();
        ImageIO.write(surface,"png",new File(args[0]));
    }
}
