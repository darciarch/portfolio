#include "softwareclip.hpp"

#include <dlfcn.h>
#include <private/qsgsoftwarelayer_p.h>
#include <private/qsgsoftwarerenderablenode_p.h>
#include <qpainter.h>
#include <qpainterpath.h>
#include <qquickwindow.h>
#include <qsgrendererinterface.h>
#include <qsgrendernode.h>
#include <qsgtextureprovider.h>

// Qt's software renderer does not paint what is behind an opaque picture. It forgets that a slanted clip shows only a
// part of the picture, so there would be holes next to the cards of the wallpaper picker. This definition comes before
// the one in Qt, which it calls and then corrects.
void QSGSoftwareRenderableNode::update() {
	using Update = void (*)(QSGSoftwareRenderableNode*);
	static const auto original = reinterpret_cast<Update>(dlsym(RTLD_NEXT, "_ZN25QSGSoftwareRenderableNode6updateEv"));
	original(this);
	if (this->m_hasClipRegion && this->m_clipRegion.rectCount() > 1) this->m_isOpaque = false;
}

namespace {

class ClipNode: public QSGRenderNode {
public:
	ClipNode() { this->setFlag(QSGNode::UsePreprocess); }

	QQuickWindow* window = nullptr;
	QPointer<QSGTextureProvider> provider;
	QRectF area;
	QColor color, borderColor;
	qreal borderWidth = 0;
	qreal corners[4] = {}; // clockwise from the top left

	[[nodiscard]] QSGSoftwareLayer* layer() const {
		return this->provider ? static_cast<QSGSoftwareLayer*>(qobject_cast<QSGLayer*>(this->provider->texture()))
		                      : nullptr;
	}

	void preprocess() override {
		if (auto* layer = this->layer(); layer && layer->updateTexture()) this->markDirty(QSGNode::DirtyMaterial);
	}

	[[nodiscard]] QPainterPath outline(qreal inset) const {
		const auto rect = this->area.adjusted(inset, inset, -inset, -inset);
		const auto limit = qMin(rect.width(), rect.height()) / 2;
		const auto radius = [&](int corner) { return qBound(0.0, this->corners[corner] - inset, qMax(0.0, limit)); };
		const auto arc = [](QPainterPath& path, qreal x, qreal y, qreal r, qreal angle) {
			if (r > 0) path.arcTo(x, y, 2 * r, 2 * r, angle, -90);
		};
		const auto a = radius(0), b = radius(1), c = radius(2), d = radius(3);
		QPainterPath path(rect.topLeft() + QPointF(0, a));
		arc(path, rect.left(), rect.top(), a, 180);
		path.lineTo(rect.right() - b, rect.top());
		arc(path, rect.right() - 2 * b, rect.top(), b, 90);
		path.lineTo(rect.right(), rect.bottom() - c);
		arc(path, rect.right() - 2 * c, rect.bottom() - 2 * c, c, 0);
		path.lineTo(rect.left() + d, rect.bottom());
		arc(path, rect.left(), rect.bottom() - 2 * d, d, 270);
		path.closeSubpath();
		return path;
	}

	void render(const RenderState* state) override {
		auto* interface = this->window->rendererInterface();
		auto* painter = static_cast<QPainter*>(
		    interface->getResource(this->window, QSGRendererInterface::PainterResource)
		);
		if (!painter) return;

		if (const auto* clip = state->clipRegion(); clip && !clip->isEmpty()) {
			painter->setClipRegion(*clip, Qt::ReplaceClip); // in the window's coordinates, so before the transform
		}
		painter->setTransform(this->matrix()->toTransform());
		painter->setOpacity(this->inheritedOpacity());
		painter->setRenderHint(QPainter::Antialiasing);
		painter->setPen(Qt::NoPen);

		if (this->color.alpha() > 0) painter->fillPath(this->outline(0), this->color);

		if (auto* layer = this->layer(); layer && !layer->pixmap().isNull()) {
			// As a brush instead of through a clip path, because only brushes have smooth edges
			QBrush brush(layer->pixmap());
			const auto size = QSizeF(layer->pixmap().size());
			brush.setTransform(QTransform::fromScale(this->area.width() / size.width(), this->area.height() / size.height()));
			painter->fillPath(this->outline(this->borderWidth), brush);
		}
		if (this->borderWidth > 0 && this->borderColor.alpha() > 0) {
			painter->strokePath(this->outline(this->borderWidth / 2), QPen(this->borderColor, this->borderWidth));
		}
	}

	[[nodiscard]] StateFlags changedStates() const override { return {}; }
	[[nodiscard]] RenderingFlags flags() const override { return BoundedRectRendering; }
	[[nodiscard]] QRectF rect() const override { return this->area; }
};

} // namespace

SoftwareClip::SoftwareClip(QQuickItem* parent): QQuickItem(parent) {
	this->setFlag(QQuickItem::ItemHasContents);
	QObject::connect(this, &SoftwareClip::changed, this, &QQuickItem::update);
}

void SoftwareClip::setSource(QQuickItem* source) {
	if (source == this->mSource) return;
	this->mSource = source;
	emit this->changed();
}

QSGNode* SoftwareClip::updatePaintNode(QSGNode* node, UpdatePaintNodeData* /*data*/) {
	if (this->width() <= 0 || this->height() <= 0 || !this->mSource) {
		delete node;
		return nullptr;
	}
	auto* clip = node ? static_cast<ClipNode*>(node) : new ClipNode();
	auto* provider = this->mSource->isTextureProvider() ? this->mSource->textureProvider() : nullptr;
	if (provider != clip->provider) {
		if (clip->provider) QObject::disconnect(clip->provider, nullptr, this, nullptr);
		if (provider) QObject::connect(provider, &QSGTextureProvider::textureChanged, this, &QQuickItem::update);
		clip->provider = provider;
	}
	clip->window = this->window();
	clip->area = QRectF(0, 0, this->width(), this->height());
	clip->color = this->mColor;
	clip->borderColor = this->mBorderColor;
	clip->borderWidth = this->mBorderWidth;
	clip->corners[0] = this->mTopLeft;
	clip->corners[1] = this->mTopRight;
	clip->corners[2] = this->mBottomRight;
	clip->corners[3] = this->mBottomLeft;
	clip->markDirty(QSGNode::DirtyMaterial | QSGNode::DirtyGeometry);
	return clip;
}
