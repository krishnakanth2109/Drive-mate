import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Platform,
  Image,
  Modal,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { profileService } from '../services/profileService';
import { useCustomer } from '../../../context/CustomerContext';
import { extractApiErrorMessage, resolveAssetUrl } from '../../../services/api';
import {
  AnimatedPressable,
  AnimatedScreen,
  StaggerItem,
} from '../../../components/animations/MotionPrimitives';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
]);

interface PendingPhotoAsset {
  uri: string;
  mimeType: string;
  fileName: string;
  fileSize?: number;
  base64DataUri?: string;
}

export default function EditProfileScreen() {
  const navigation = useNavigation<any>();
  const { currentUser, setCurrentUser } = useCustomer();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [profession, setProfession] = useState('');
  const [email, setEmail] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(currentUser?.avatarUrl || null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [pickerSheetVisible, setPickerSheetVisible] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhotoAsset | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uploadLockRef = useRef(false);

  const loadMe = useCallback(async () => {
    try {
      setError(null);
      const data = await profileService.getMe();
      setName(data.name || '');
      setPhone(data.phone || '');
      setCity(data.city || '');
      setProfession(data.profession || '');
      setEmail(data.email || '');
      setAvatarUrl(data.avatarUrl || null);
      setAvatarLoadError(false);
    } catch (err: any) {
      setError(extractApiErrorMessage(err, 'Could not fetch profile details.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const validateAndStageAsset = (asset: ImagePicker.ImagePickerAsset) => {
    const inferredMime =
      asset.mimeType?.toLowerCase() ||
      (asset.uri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');

    if (!ALLOWED_MIME_TYPES.has(inferredMime)) {
      Alert.alert(
        'Unsupported File Type',
        'Please select a valid JPG, JPEG, PNG, WEBP, or HEIC image.'
      );
      return;
    }

    const base64Bytes = asset.base64
      ? Math.floor((asset.base64.length * 3) / 4)
      : undefined;
    const sizeBytes = asset.fileSize || base64Bytes || 0;

    if (sizeBytes > MAX_PHOTO_BYTES) {
      Alert.alert(
        'Image Too Large',
        'Profile photo must be 5 MB or smaller. Please choose a smaller photo.'
      );
      return;
    }

    const ext = inferredMime.split('/')[1] || 'jpg';
    const fileName = asset.fileName || `profile_${Date.now()}.${ext}`;
    const base64DataUri = asset.base64
      ? `data:${inferredMime};base64,${asset.base64}`
      : undefined;

    setPendingPhoto({
      uri: asset.uri,
      mimeType: inferredMime,
      fileName,
      fileSize: sizeBytes,
      base64DataUri,
    });
  };

  const handleOpenCamera = async () => {
    setPickerSheetVisible(false);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'Please allow camera access in Settings to take a new profile photo.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]) {
        validateAndStageAsset(result.assets[0]);
      }
    } catch (err: any) {
      Alert.alert('Camera Error', err?.message || 'Unable to open camera on this device.');
    }
  };

  const handleOpenGallery = async () => {
    setPickerSheetVisible(false);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Gallery Permission Needed',
          'Please grant photo library access in Settings to choose a profile photo.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]) {
        validateAndStageAsset(result.assets[0]);
      }
    } catch (err: any) {
      Alert.alert('Gallery Error', err?.message || 'Unable to open photo library.');
    }
  };

  const handleConfirmUploadPhoto = async () => {
    if (!pendingPhoto || uploadLockRef.current || uploadingPhoto) return;

    uploadLockRef.current = true;
    setUploadingPhoto(true);
    setUploadProgress(5);

    try {
      const res = await profileService.uploadAvatar({
        uri: pendingPhoto.uri,
        mimeType: pendingPhoto.mimeType,
        fileName: pendingPhoto.fileName,
        base64DataUri: pendingPhoto.base64DataUri,
        onProgress: (pct) => setUploadProgress(pct),
      });

      const updatedAvatar = res?.avatarUrl || res?.user?.avatarUrl || null;
      const mergedUser = res?.user
        ? { ...currentUser, ...res.user }
        : currentUser
          ? { ...currentUser, avatarUrl: updatedAvatar }
          : null;

      setAvatarUrl(updatedAvatar);
      setAvatarLoadError(false);
      if (mergedUser) {
        setCurrentUser(mergedUser);
        await AsyncStorage.setItem('user', JSON.stringify(mergedUser));
      }

      setPendingPhoto(null);
      Alert.alert('Photo Updated', 'Your profile photo has been updated.');
    } catch (err: any) {
      Alert.alert(
        'Upload Failed',
        extractApiErrorMessage(err, 'Could not upload profile photo. Please try again.')
      );
    } finally {
      uploadLockRef.current = false;
      setUploadingPhoto(false);
      setUploadProgress(0);
    }
  };

  const handleRemovePhoto = async () => {
    setPickerSheetVisible(false);
    if (!avatarUrl || uploadLockRef.current) return;

    Alert.alert('Remove Profile Photo', 'Revert your profile picture to initials?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          uploadLockRef.current = true;
          setUploadingPhoto(true);
          try {
            const res = await profileService.removeAvatar();
            const mergedUser = res?.user
              ? { ...currentUser, ...res.user }
              : currentUser
                ? { ...currentUser, avatarUrl: null }
                : null;
            setAvatarUrl(null);
            if (mergedUser) {
              setCurrentUser(mergedUser);
              await AsyncStorage.setItem('user', JSON.stringify(mergedUser));
            }
          } catch (err: any) {
            Alert.alert('Remove Failed', extractApiErrorMessage(err));
          } finally {
            uploadLockRef.current = false;
            setUploadingPhoto(false);
          }
        },
      },
    ]);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Validation', 'Name cannot be empty.');
      return;
    }
    try {
      setSaving(true);
      const updated = await profileService.updateProfile({
        name: name.trim(),
        phone: phone.trim(),
        city: city.trim(),
        profession: profession.trim(),
      });
      const mergedUser = { ...currentUser, ...updated };
      setCurrentUser(mergedUser);
      await AsyncStorage.setItem('user', JSON.stringify(mergedUser));
      Alert.alert('Saved', 'Your profile details were updated.');
      navigation.goBack();
    } catch (err: any) {
      Alert.alert('Update Failed', extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const resolvedAvatar = resolveAssetUrl(avatarUrl);
  const initialLetter = (name || currentUser?.name || 'P')[0].toUpperCase();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#1a1a2e" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Profile</Text>
        <View style={{ width: 32 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#F97316" />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errText}>{error}</Text>
          <TouchableOpacity style={styles.btn} onPress={loadMe}>
            <Text style={styles.btnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <AnimatedScreen style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.form}>
          <StaggerItem index={0} style={styles.avatarSection}>
            <TouchableOpacity
              onPress={() => setPickerSheetVisible(true)}
              style={styles.avatarTapArea}
              disabled={uploadingPhoto}
            >
              <View style={styles.avatarCircle}>
                {resolvedAvatar && !avatarLoadError ? (
                  <Image
                    source={{ uri: resolvedAvatar }}
                    style={styles.avatarImg}
                    onError={() => setAvatarLoadError(true)}
                  />
                ) : (
                  <Text style={styles.avatarInitial}>{initialLetter}</Text>
                )}
              </View>
              <View style={styles.cameraFab}>
                <Ionicons name="camera" size={16} color="#fff" />
              </View>
            </TouchableOpacity>

            <View style={styles.avatarActions}>
              <TouchableOpacity
                style={styles.changePhotoBtn}
                onPress={() => setPickerSheetVisible(true)}
                disabled={uploadingPhoto}
              >
                <Text style={styles.changePhotoText}>
                  {uploadingPhoto ? 'Uploading...' : 'Change Profile Photo'}
                </Text>
              </TouchableOpacity>
              {resolvedAvatar ? (
                <TouchableOpacity onPress={handleRemovePhoto} disabled={uploadingPhoto}>
                  <Text style={styles.removePhotoText}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </StaggerItem>

          <StaggerItem index={1}>
          <Text style={styles.label}>Full Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Full Name" />

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={[styles.input, { backgroundColor: '#f1f5f9', color: '#64748b' }]}
            value={email}
            editable={false}
          />

          <Text style={styles.label}>Phone</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone number"
            keyboardType="phone-pad"
          />

          <Text style={styles.label}>City</Text>
          <TextInput style={styles.input} value={city} onChangeText={setCity} placeholder="City" />

          <Text style={styles.label}>Profession</Text>
          <TextInput
            style={styles.input}
            value={profession}
            onChangeText={setProfession}
            placeholder="Profession"
          />

          <AnimatedPressable
            style={[styles.btn, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnText}>Save Changes</Text>
            )}
          </AnimatedPressable>
          </StaggerItem>
        </ScrollView>
        </AnimatedScreen>
      )}

      {/* Photo Source Selection Modal */}
      <Modal
        visible={pickerSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerSheetVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setPickerSheetVisible(false)}
        >
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>Update Profile Photo</Text>
            <TouchableOpacity style={styles.sheetOption} onPress={handleOpenCamera}>
              <Ionicons name="camera-outline" size={22} color="#1a1a2e" />
              <Text style={styles.sheetOptionText}>Take Photo with Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetOption} onPress={handleOpenGallery}>
              <Ionicons name="images-outline" size={22} color="#1a1a2e" />
              <Text style={styles.sheetOptionText}>Choose from Gallery</Text>
            </TouchableOpacity>
            {resolvedAvatar ? (
              <TouchableOpacity style={styles.sheetOption} onPress={handleRemovePhoto}>
                <Ionicons name="trash-outline" size={22} color="#ef4444" />
                <Text style={[styles.sheetOptionText, { color: '#ef4444' }]}>
                  Remove Current Photo
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.sheetOption, styles.sheetCancel]}
              onPress={() => setPickerSheetVisible(false)}
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Photo Preview & Confirm Modal */}
      <Modal
        visible={Boolean(pendingPhoto)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!uploadingPhoto) setPendingPhoto(null);
        }}
      >
        <View style={styles.previewBackdrop}>
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>Preview Profile Photo</Text>
            {pendingPhoto ? (
              <Image source={{ uri: pendingPhoto.uri }} style={styles.previewImage} />
            ) : null}
            {uploadingPhoto ? (
              <View style={styles.progressWrap}>
                <ActivityIndicator size="small" color="#F97316" />
                <Text style={styles.progressText}>
                  Uploading photo{uploadProgress > 0 ? ` (${uploadProgress}%)` : '...'}
                </Text>
              </View>
            ) : (
              <Text style={styles.previewHint}>
                JPEG, PNG, WEBP, HEIC • Max 5 MB
              </Text>
            )}
            <View style={styles.previewButtons}>
              <TouchableOpacity
                style={[styles.previewBtn, styles.previewCancelBtn]}
                disabled={uploadingPhoto}
                onPress={() => setPendingPhoto(null)}
              >
                <Text style={styles.previewCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.previewBtn,
                  styles.previewConfirmBtn,
                  uploadingPhoto && { opacity: 0.6 },
                ]}
                disabled={uploadingPhoto}
                onPress={handleConfirmUploadPhoto}
              >
                <Text style={styles.previewConfirmText}>
                  {uploadingPhoto ? 'Uploading...' : 'Use This Photo'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFDF9', paddingTop: Platform.OS === 'android' ? 36 : 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#FFEDD5',
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#1C1917' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errText: { color: '#ef4444', marginBottom: 14, textAlign: 'center' },
  form: { padding: 20, paddingBottom: 40 },
  avatarSection: {
    alignItems: 'center',
    marginBottom: 16,
    paddingVertical: 10,
  },
  avatarTapArea: {
    position: 'relative',
    marginBottom: 12,
  },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#FFF7ED',
    borderWidth: 3,
    borderColor: '#F97316',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    fontSize: 38,
    fontWeight: '800',
    color: '#F97316',
  },
  cameraFab: {
    position: 'absolute',
    right: 0,
    bottom: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F97316',
    borderWidth: 3,
    borderColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  changePhotoBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  changePhotoText: {
    color: '#EA580C',
    fontWeight: '700',
    fontSize: 13,
  },
  removePhotoText: {
    color: '#ef4444',
    fontWeight: '600',
    fontSize: 13,
  },
  label: { fontSize: 13, fontWeight: '600', color: '#57534E', marginBottom: 6, marginTop: 14 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#FED7AA',
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: '#1C1917',
  },
  btn: {
    marginTop: 26,
    backgroundColor: '#F97316',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 14,
    textAlign: 'center',
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  sheetOptionText: {
    fontSize: 15.5,
    fontWeight: '600',
    color: '#1e293b',
  },
  sheetCancel: {
    borderBottomWidth: 0,
    justifyContent: 'center',
    marginTop: 6,
  },
  sheetCancelText: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#64748b',
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  previewCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
  },
  previewTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 16,
  },
  previewImage: {
    width: 176,
    height: 176,
    borderRadius: 88,
    borderWidth: 3,
    borderColor: '#F97316',
    marginBottom: 14,
  },
  previewHint: {
    fontSize: 12,
    color: '#78716C',
    marginBottom: 18,
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 18,
  },
  progressText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#EA580C',
  },
  previewButtons: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  previewBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  previewCancelBtn: {
    backgroundColor: '#FFF7ED',
  },
  previewConfirmBtn: {
    backgroundColor: '#F97316',
  },
  previewCancelText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 14,
  },
  previewConfirmText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
});
