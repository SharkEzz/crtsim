/* The faceplate, already in the units of the scene. */
in vec3 position;
uniform mat4 viewMatrix, projectionMatrix;
out vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
