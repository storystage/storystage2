# Blender: installing it, and using it

Blender is a free 3D program. The kit needs it for one thing: giving a skeleton to a character that has none, so it can walk and gesture. Everything else works without it.

It's free for schools and for any other use. Get it only from **blender.org**.

## What to tell the teacher

Give only the steps for their computer. Don't name a button on the website unless you've read it there: the page changes. Say that it's a large download, a few hundred megabytes, so it may take a while on a school network.

### Before they start

- Is it a **school computer**? The school may not allow new programs. If so, they should ask their IT support for "Blender, the current LTS version, from blender.org", or do this one step on another computer.
- It needs a computer from roughly the last ten years, with 8 GB of memory. An older **Intel** Mac needs Blender **4.5 LTS**, the last that runs on it. Blender doesn't run on iPads or Android tablets, or on most Chromebooks.

### Windows, on your own computer

1. In your browser, go to **blender.org/download**.
2. Download Blender for Windows: the big button there is the newest version, which is fine. (Any version from 4.2 will do. A school may prefer the one marked **LTS**, which is kept steady for two years.)
3. When it's finished, open the file from your Downloads folder.
4. Follow its steps, and leave everything as it suggests. Windows will ask for permission to install it.
5. Open Blender once from the Start menu, to see that it starts. Then close it.

### Windows, without administrator rights

Blender also comes as a **.zip** that needs no installing.

1. Go to **blender.org/download**. Under the big button, open the list of other versions, and choose the Windows one that is a **.zip** (it may be called "portable").
2. When it's finished, find it in Downloads. Right-click it and choose **Extract All**. Extract it into **Documents**.
3. Open the new folder, and the folder inside it, and double-click **blender** (or **blender.exe**).
4. If Windows or the school's settings stop it, don't try to get round them. Ask your IT support.

### Mac

1. Go to **blender.org/download**. Choose the Mac version. The Apple menu, About This Mac, says which chip you have: an **Apple** one (M1 or later) takes the newest version, and an **Intel** one takes 4.5 LTS, from the previous versions.
2. Open the file when it's finished, and drag **Blender** onto **Applications**.
3. Open Blender once from Applications, and choose **Open** if the Mac asks. Then close it.

Then: "Tell me when Blender opens, and I'll carry on."

## Using it

`KIT blender` says whether Blender can be reached from here. It looks where the installers and an unpacked .zip leave it. If the teacher put it somewhere else, ask where, and add `--blender "<path to the program>"`.

**Claude's commands sometimes run in a sealed-off space** that can't see the teacher's programs, and then Blender isn't found even though it's installed. That isn't the teacher's mistake, so don't ask them to install it again. `rig` leaves a folder ready, and the teacher does one step:

1. Open Blender. Click anywhere to close its welcome picture.
2. At the top, click **Scripting**. If you can't see it, make the window wider.
3. In the middle panel, click **Open**, find the folder "<name> (skeleton)", choose **Add a skeleton.py**, and click the button that opens it, at the bottom right. Its words then show in the panel.
4. Press the **Run Script** button, a triangle ▶ at the top of the same panel. Blender stops answering for up to a minute. That's normal.
5. A small message says it's done. Come back here and say so.

Then run `KIT rigged "<that folder>"`. The folder has to be one the teacher can open: put it in their lesson folder with `--out`.

If it says it didn't work, read "what happened.txt" in that folder.
