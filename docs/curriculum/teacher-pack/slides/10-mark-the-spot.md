---
case: 10
label: Extra lesson
title: Mark the spot
ages: 7–11
---

# Mark the spot

On a film set, a mark on the floor shows an actor where to stop. We put a marker on our stage, and send a character to it.

> Timing: 2 minutes. This is one lesson of about 55 minutes, in pairs. It isn't one of the nine use cases: use it whenever your class wants a character to go to an empty place, where there's no prop or person to walk to.
> Before the lesson: the class should have done guided films 1 and 2 in Learn, or have made a frame and coded it. Guided film 6, Mark the spot, teaches the same steps, one at a time, so try it yourself first.
> The film: these slides use Fox and Rabbit, to code (fox-and-rabbit-to-code.storystage), from the teacher pack. Open it with Open a copy… in the Film menu. Any film with a character on the stage works too.
> Say: "Today we'll learn a trick that real film makers use, to get an actor to exactly the right place."

## words | Words we will use

- marker: a place on the stage, with a name
- target: where a block sends someone
- Camera view: what the viewer will see
- Look around: move about without moving the camera
- x, y and z: three numbers that say where something is
- height: how far up something is. It's y

> Timing: 3 minutes. Come back to this slide as each word comes up.
> Say: "A marker is a place with a name. It isn't a person or a prop."
> Ask: "When you say 'meet me by the gate', what does 'by the gate' do?"
> Answer: it names a place, so that everyone goes to the same spot. A marker does that on the stage.
> For younger classes: leave out x, y and z until the slide "Move the marker, keep the code".

## ask | How does an actor know where to stop?

> Timing: 3 minutes. Pairs talk for 1 minute, then share.
> Answer: on a film set, someone puts a mark on the floor, often a cross of coloured tape. The actor walks to it without looking down. This is called "hitting your mark".
> Ask: "Why does it matter if the actor stops a metre too soon?"
> Answer: the camera is pointing at the mark. An actor in the wrong place could be out of the picture, out of focus, or hiding someone else.
> Do: put a cross of tape on the classroom floor, and ask someone to walk to it while looking at the class.

## lesson | Our lesson: send a character to a place

- put a marker on the stage
- use the marker in a block
- move the marker, and keep the code

> Timing: about 40 minutes for the slides that follow, with a film open in each pair.
> Say: "Until now, our characters have walked to things: a bush, a friend. Today they'll walk to a place where there's nothing at all."

## steps | Add a marker

1. Press Look around.
2. Hold down Circle round to the right, until you see the stage from the back.
3. Press Zoom in 4 times.
4. Press Add a marker here.

The marker goes where you are.

> Timing: 5 minutes. All four controls are under the picture on the Production stage.
> Do: show it on the board first. Then pairs do it.
> Say: "Imagine you're walking about on the stage with the marker in your hand. When you press Add a marker here, you put it down where you are."
> Why go round to the back? The marker lands where you're standing, not where you're looking. From the camera's own place, it would land on the camera, where the viewer can't see it.
> Watch for: a pair who press Add a marker here in Camera view. Their marker is at the camera. Choose it in Objects in this scene, press Remove, and start again with Look around.

## steps | Put it on the ground, and name it

1. In Objects in this scene, press Put on the ground.
2. Press Camera view. Can you see your marker?
3. Press Rename. Type a name, such as in the middle.

picture: marker-stage.png

> Timing: 5 minutes.
> If Objects in this scene is rolled up, press Unfold. If the marker isn't chosen, choose it in the list first.
> The marker shows as a small shape while you plan: yellow while it's chosen, and blue when it isn't. It never shows in Rehearse, in the Screening room or in the exported film.
> A good name says where the marker is. StoryStage makes it one word: "in the middle" becomes inTheMiddle.
> Ask: "Why is inTheMiddle a better name than marker1?"
> Answer: it says where the marker is, so anyone reading the code knows where the character is going. That matters most when a scene has two or three markers.
> Watch for: a marker that isn't in the picture. Change its x or z in Objects in this scene.

## ask | Your marker started up in the air. Why?

> Timing: 2 minutes.
> Answer: it lands where you are, and when you look around you're at about the height of a person's eyes: 1.6 metres in this film. Its y number says so. Put on the ground makes y 0.
> Ask: "What would happen if a fox went to a marker up in the air?"
> Answer: it depends on the block. With walk to, the fox stays on the ground and stops underneath. With move to, the fox goes up to the marker, and hangs in the air.

## steps | Send your character there

1. Next to Blocks for, choose your character.
2. Find walk to, under moving about.
3. Drag it into When the scene starts.
4. Choose your marker from the list.

picture: marker-menu.png

> Timing: 8 minutes. Pairs do this in their own film.
> The list opens as soon as the block is dropped. Markers are near the end of it.
> Characters move in their own way, so the block's words change: birds "go to", fish "swim to" and snakes "slither to".
> If they're stuck: can't find walk to? Scroll down the list of blocks, past position, to moving about.
> Watch for: a pair who close the list without choosing. The block needs a target, so drag it in again.

## blocks | What will the fox do?

- event | when the scene starts
  - move | fox walk to inTheMiddle
  - move | fox turn to face rabbit

Predict first. Then press Rehearse.

> Timing: 4 minutes.
> Ask: "What will we see? Where will the fox stop, and which way will it look?"
> Answer: the fox walks to the marker in the middle of the meadow and stops there. Then it turns to look at the rabbit. We don't see the marker.
> Ask: "Why do we need the second block?"
> Answer: when the fox gets there, it's still facing the way it walked. Turn to face makes it look at the rabbit, so the viewer knows who it's thinking about.
> If the turn is hard to see, move the marker further back. The fox then has further to turn.

## picture | The fox hits its mark

picture: marker-rehearse.png

The fox is in the middle, looking at the rabbit. Where did the marker go?

> Timing: 2 minutes.
> Say: "Compare this with your own film. Did your character hit its mark?"
> Ask: "Where did the marker go?"
> Answer: it's still there, but it's hidden. A marker is for the people making the film, not the people watching it, just as tape on the floor of a film set stays out of the shot.

## steps | Move the marker, keep the code

1. Choose your marker in Objects in this scene.
2. Change x. Which way did it go?
3. Change z. Which way did it go now?
4. Press Rehearse. Did you change any blocks?

> Timing: 7 minutes. This is the big idea of the lesson.
> Do: in the fox film, change x to 2. The marker moves left, towards the tree. Change z to 3. It comes nearer to the camera.
> Answer (x and z): in this film, a bigger x goes left and a smaller x goes right. A bigger z goes further away and a smaller z comes nearer. In another film it depends on where the camera is, so let pairs find out.
> Answer (did you change any blocks?): no. The fox goes to the marker's new place, and the code is the same. The block says "go to inTheMiddle", not "go to these numbers".
> Say: "That's why programmers give things names. We change the place once, and every block that uses its name follows."
> Watch for: a name that isn't true any more. If inTheMiddle has moved to the tree, press Rename. The blocks change with it.

## ask | Which of these work with a marker?

A. The fox runs to the marker.
B. The marker walks to the fox.
C. The fox turns to face the marker.
D. The marker says hello.
E. The fox sits on the marker.

> Timing: 3 minutes. Hands up, or stand up for yes and sit down for no.
> Answer: A and C only. A marker is a place to go to or to face. It never does anything itself, so it can't walk (B) or speak (D). There's nothing there, so nobody can sit on it (E). StoryStage doesn't offer those choices.
> Ask: "What could you use, if you want something the fox can sit on?"
> Answer: a prop, such as a log or a chair from Backstage.

## ask | Bug hunt: the fox is hanging in the air!

The code says: fox move to marker1.

> Timing: 5 minutes. Pairs find the cause, then try the fix.
> Do: make the bug on the board. Add a new marker, don't put it on the ground, and use move to, under position, with the marker.
> Answer (the cause): the marker is up in the air, and move to takes the fox all the way to it.
> Answer (the fix): choose the marker and press Put on the ground. Using walk to works too, because the fox then stays on the ground.
> Ask: "When would you want a marker in the air?"
> Answer: for something that flies, such as a bird, a dragon or a balloon.

## steps | Stretch: a mark for the camera

1. Press Look around. Find a good view of your scene.
2. Press Add a marker here. Leave it in the air.
3. Next to Blocks for, choose camera.
4. Add move to and line up with, and choose your new marker.

picture: marker-camera.png

> Timing: 10 minutes, for pairs who finish early.
> Say: "Film crews mark places for the camera too, so that a move is the same in every take."
> Stretch: make the camera start on the whole scene, then move in for a close-up of one character.
> Answer: the scene starts in the camera's own place, with everyone in the picture. One block then moves it: camera move to and line up with cameraSpot. "Line up with" turns the camera the same way that you were facing when you added the marker, so you get the view you chose.
> Watch for: Put on the ground. It would put the camera on the ground too, and level it. Leave this marker where it is.
> Watch for: two moves that should happen at once. To move the camera while the fox walks, put both blocks in do together.

## check | What we did

- I can put a marker on the stage and give it a good name.
- I can send a character to a marker.
- I can move the marker without changing my code.
- I can say what a marker can't do.

> Timing: 3 minutes.
> Pairs show each other their films. The partner points to where the marker is, though they can't see it.
> Next: use a marker in your own film, wherever a character needs to go to an empty place. Two characters can have a marker each, so they stop side by side.
> At home, or for anyone who missed the lesson: guided film 6 in Learn, Mark the spot.
