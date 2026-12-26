import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.File;
import java.util.Random;
import javax.imageio.ImageIO;
import static java.lang.Math.*;

// The transparent mark uses the path, stroke and dot from branding/morn.svg.
class LockerArt {
    static final int PINK=0xff2d7e, DOT=0xff77a6;
    static Graphics2D draw(BufferedImage b){
        var g=b.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING,RenderingHints.VALUE_ANTIALIAS_ON);
        return g;
    }
    static void save(BufferedImage b,String name)throws Exception{
        ImageIO.write(b,"PNG",new File("companion/art/"+name+".png"));
    }
    static void symbol(Graphics2D g,int rgb){
        g.scale(192./40,192./40);
        g.setColor(new Color(rgb));
        g.setStroke(new BasicStroke(3.6f,BasicStroke.CAP_ROUND,BasicStroke.JOIN_ROUND));
        var mark=new Path2D.Double();
        mark.moveTo(7.2,29.5);mark.lineTo(7.2,15.8);
        mark.lineTo(13.6,23);mark.lineTo(20,13.6);
        mark.lineTo(26.4,23);mark.lineTo(32.8,15.8);mark.lineTo(32.8,29.5);
        g.draw(mark);
        g.setColor(new Color(rgb==PINK?DOT:rgb));
        g.fill(new Ellipse2D.Double(25.8,7.6,6.4,6.4));
    }
    static BufferedImage logo(int rgb,boolean glow){
        var b=new BufferedImage(192,192,BufferedImage.TYPE_INT_ARGB);
        var g=draw(b);symbol(g,rgb);g.dispose();
        if(!glow)return b;
        var lit=new BufferedImage(192,192,BufferedImage.TYPE_INT_ARGB);
        for(int y=0;y<192;y++)for(int x=0;x<192;x++){
            double a=0;
            for(int i=-26;i<=26;i+=2)for(int j=-26;j<=26;j+=2){
                if(x+i<0||x+i>=192||y+j<0||y+j>=192)continue;
                a+=(b.getRGB(x+i,y+j)>>>24)/255.*exp(-(i*i+j*j)/206.);
            }
            lit.setRGB(x,y,((int)min(190,1.86*a)<<24)|rgb);
        }
        var h=draw(lit);h.drawImage(b,0,0,null);h.dispose();return lit;
    }
    static void text(Graphics2D g,String s,int y,int size,int rgb) {
        g.setFont(new Font("SansSerif",Font.BOLD,size));g.setColor(new Color(rgb));
        g.drawString(s,(80-g.getFontMetrics().stringWidth(s))/2,y);
    }
    static void burst(Graphics2D g,int x,int y,int radius,int rgb,double q){
        for(int i=0;i<18;i++){
            double a=i*PI/9, r=radius*(i%2==0?1:.78);
            for(int j=1;j<=5;j++){
                double t=max(0,q-.04*j);
                g.setColor(new Color(rgb|((int)(255*(1-q*q)*(1-j*.13))<<24),true));
                g.fillOval((int)(x+r*t*cos(a)),(int)(y+r*t*sin(a)+8*t*t),3,3);
            }
        }
    }
    // Build the same 16-frame print for both the launcher and the in-game cloth.
    // A separate transparent light pass keeps the highlights bright in dark worlds.
    static void banner(Graphics2D g,int frame,boolean lightOnly){
        if(!lightOnly){
            // A repeating twill weave keeps all 16 frames compact.
            for(int y=0;y<128;y++)for(int x=0;x<80;x++){
                double fold=cos(.21*x+y*.009)*6+sin(.087*x-y*.013)*5;
                int tone=(int)(fold+((x+y*3)%5==0?2:-1)+((x+y)%2)*1.5-y*.19);
                if(x<3||x>76||y<3||y>124)tone-=18;
                if(x==4||x==75||y==4||y==123)tone+=9;
                g.setColor(new Color(151+tone,133+tone,199+tone));g.fillRect(x,y,1,1);
            }
            g.setColor(new Color(232,216,255,82));
            for(int y=6;y<123;y+=4){g.fillRect(3,y,1,2);g.fillRect(76,y,1,2);}
            for(int x=6;x<75;x+=4)g.fillRect(x,124,2,1);
        }
        double wave=(1+cos(frame*PI/8))/2;
        var mark=new Polygon(new int[]{21,32,40,48,59,55,25},
            new int[]{43,52,38,52,43,65,65},7);
        g.setStroke(new BasicStroke(2f,BasicStroke.CAP_ROUND,BasicStroke.JOIN_ROUND));
        for(int j=14;j>0;j--){
            g.setColor(new Color(255,218,0,(int)((4+wave*7)*(15-j)/10)));
            g.setStroke(new BasicStroke(2*j,BasicStroke.CAP_ROUND,BasicStroke.JOIN_ROUND));
            g.draw(mark);g.drawLine(27,69,53,69);
        }
        g.setPaint(new GradientPaint(0,41,new Color(0xffffa4),0,66,new Color(0xffce00)));
        g.fill(mark);
        g.setColor(new Color(0xfff316));g.fillRect(25,68,30,4);
        g.setColor(new Color(0xfffaa0));g.fillRect(26,68,28,1);
        for(int x:new int[]{21,40,59}){
            int y=x==40?36:41;
            g.setColor(new Color(0xfff818));g.fillOval(x-3,y-3,6,6);
            g.setColor(new Color(0xffffdd));g.fillRect(x-1,y-2,2,2);
        }
        g.setColor(new Color(0xffae00));g.fillPolygon(new int[]{37,40,43,40},new int[]{56,51,56,61},4);
        g.setColor(Color.WHITE);g.fillRect(39,53,2,3);
        for(int i=0;i<3;i++){
            int x=new int[]{15,50,65}[i],y=new int[]{58,32,54}[i];
            int t=(int)round(2+2*cos(frame*PI/8+i*2.1));
            g.setColor(new Color(0xffffb0));g.fillRect(x,y-t,1,t*2+1);g.fillRect(x-t/2,y,t/2*2+1,1);
        }
    }
    static void paint(Graphics2D g,int id,int frame) {
        if(id>=16){banner(g,frame,id==17);return;}
        Random rand=new Random(id+51);
        double t=frame/16.;
        int base=switch(id){case 1->0x0a0b0d;case 2->0xfd00b5;case 3->0xc50085;case 4->0xdadadd;default->0x080610;};
        g.setColor(new Color(base));g.fillRect(0,0,80,128);
        if(id<=4){
            g.drawImage(logo(switch(id){case 1,3->0xffffff;case 2->0x12101a;default->PINK;},false),-3,20,86,86,null);return;
        }
        int sky=switch(id){case 5,10->0x234caa;case 6->0x108177;case 7->0x4a1d82;case 8->0x67385f;default->0x110e19;};
        g.setPaint(new GradientPaint(0,0,new Color(0x050416),65,115,new Color(sky)));g.fillRect(0,0,80,128);
        for(int i=0;i<90;i++){
            g.setColor(new Color(0xbde8ff|((int)(87+80*cos(i+t*2*PI))<<24),true));
            g.fillRect(rand.nextInt(80),rand.nextInt(128),1+(i%8==0?1:0),1);
        }
        if(id<=7||id==10){
            g.setColor(new Color(id==6?0x56c9cb:0x448cee));g.fillOval(20,16,33,33);
            g.setColor(new Color(0x101435));g.fillOval(28,12,29,27);
            for(int x=0;x<80;x+=4){
                int y=80+rand.nextInt(39);
                g.setColor(new Color(0x080a1a));
                if(id==10) g.fillRect(x,y,6,128-y);
                else {g.fillRect(x,y,2,128-y);for(int i=0;i<5;i++)g.fillPolygon(new int[]{x-3-i,x+1,x+5+i},new int[]{y+10+i*6,y+i*5,y+10+i*6},3);}
            }
        }
        if(id==8||id==10||id==13||id==14||id==15){
            if(id!=13){
                for(int x=0;x<80;x+=6){
                    int y=66+rand.nextInt(40);
                    g.setColor(new Color(0x05030b));g.fillRect(x,y,7,128-y);
                    for(int n=y+4;n<121;n+=6)if(rand.nextBoolean()){g.setColor(new Color(rand.nextBoolean()?0x954b80:0xe7a449));g.fillRect(x+2,n,2,2);}
                }
            }
            if(id!=14){
                burst(g,17,37,21,0xff234b,t);burst(g,58,27,25,0xd557ff,(t+.5)%1);burst(g,40,54,13,0xffda51,(t+.2)%1);
            }
        }
        if(id==8){
            g.setColor(new Color(0x080814));g.fillRect(0,96,80,32);
            for(int j=0;j<115;j++){
                int x=rand.nextInt(80),y=96+rand.nextInt(32);
                int k=(int)(9*sin(t*PI*2+y*.57));
                g.setColor(new Color(x<37?0xa83d4c9d:0xa8613599,true));
                if(abs(x-40)<28)g.fillRect(x+k,y,3+rand.nextInt(8),1);
            }
        }
        if(id==9||id==12){
            int fg=id==9?0xf3c354:0xe545ab;
            text(g,id==9?"2021":"2022",54,24,fg);
            g.setColor(new Color(id==9?fg:0x5edaff));g.drawRect(7,65,65,8);
            for(int i=0;i<frame;i++)g.fillRect(9+4*i,67,3,5);
            text(g,"LOADING",91,11,id==9?fg:0x5edaff);
        }
        if(id==11){
            text(g,"2",29,30,0xfaca69);text(g,"2",98,30,0xfaca69);text(g,"2",124,30,0xe3a559);
            g.setColor(new Color(0xdb9638));g.fillOval(19,30,42,42);
            g.setColor(new Color(0xfff4d4));g.fillOval(22,33,36,36);
            g.setColor(new Color(0x34261b));
            for(int j=0;j<12;j++){g.fillRect(39,35,2,3);g.rotate(PI/6,40,51);}
            g.drawLine(40,51,47,47);g.rotate(t*PI*2,40,51);g.drawLine(40,51,40,36);
        }
        if(id==13){
            g.setStroke(new BasicStroke(1.4f,BasicStroke.CAP_ROUND,BasicStroke.JOIN_ROUND));
            g.setColor(new Color(0x38fa83));
            g.drawPolyline(new int[]{11,6,19,23,26,20,24,31,30,15,11},new int[]{66,60,39,35,26,24,20,23,30,67,66},11);
            g.drawLine(14,46,22,51);
            g.setColor(new Color(0x9752ff));
            g.drawOval(26,37,50,76);
            g.setColor(new Color(0xfa4898));g.drawLine(14,79,13,102);g.drawLine(8,102,19,102);g.drawOval(8,68,12,15);
            g.translate(15,3);g.rotate(.12,35,68);
            g.setFont(new Font("Serif",Font.ITALIC,14));
            for(int j=0;j<3;j++){
                g.setColor(new Color(new int[]{0x67f5bc,0x85c5ff,0xff6eca}[j]));
                g.drawString(new String[]{"Happy","New","Year"}[j],j==0?12:18,60+j*17);
            }
        }
        if(id==15)for(int i=0;i<130;i++){
            g.setColor(Color.getHSBColor(rand.nextFloat(),.85f,1));g.fillRect(rand.nextInt(80),(rand.nextInt(128)+8*frame)%128,2,4);
        }
    }
    static void wheels()throws Exception{
        for(int j=0;j<=8;j++){
            var sheet=new BufferedImage(512,512,BufferedImage.TYPE_INT_ARGB);
            var g=draw(sheet);
            for(int slot=0;slot<8;slot++){
                boolean active=j==slot;
                if(j!=8&&!active)continue;
                double angle=112.5-slot*45;
                g.setColor(new Color(active?0xdd41566b:0xe0161821,true));
                g.fill(new Arc2D.Double(2,2,508,508,angle-.26,-44.48,Arc2D.PIE));
                if(active){
                    g.setColor(Color.WHITE);
                    g.setStroke(new BasicStroke(9));
                    g.draw(new Arc2D.Double(153,153,206,206,angle,-45,Arc2D.OPEN));
                }
            }
            g.setComposite(AlphaComposite.Clear);
            g.fillOval(157,157,198,198);
            g.dispose();save(sheet,"ring"+j);
        }
    }
    public static void main(String[] args)throws Exception{
        java.nio.file.Files.createDirectories(java.nio.file.Path.of("companion/art"));
        wheels();
        save(logo(PINK,true),"badge");
        for(int id=0;id<18;id++){
            int frames=id<5?1:16;
            var b=new BufferedImage(80,128*frames,2);
            for(int f=0;f<frames;f++){
                var g=draw(b);g.translate(0,128*f);g.clipRect(0,0,80,128);
                paint(g,id,f);g.dispose();
            }
            save(b,"cloth"+id);
        }
    }
}
